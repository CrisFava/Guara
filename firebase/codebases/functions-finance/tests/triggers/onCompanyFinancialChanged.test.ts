import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase-functions/v2/firestore", () => ({
  onDocumentWritten: (_config: unknown, handler: (event: any) => Promise<void>) =>
    handler,
}));
vi.mock("../../src/repositories/account.repository", () => ({
  AccountRepository: { getById: vi.fn() },
}));
vi.mock("../../src/repositories/finance-settings.repository", () => ({
  FinanceSettingsRepository: { getGeneral: vi.fn() },
}));
vi.mock("../../src/repositories/subcategory.repository", () => ({
  SubcategoryRepository: { findOrCreate: vi.fn() },
}));
vi.mock("../../src/repositories/transaction.repository", () => ({
  TransactionRepository: {
    listByGroupId: vi.fn(),
    save: vi.fn(),
    delete: vi.fn(),
  },
}));

const { onCompanyFinancialChanged } = await import(
  "../../src/triggers/onCompanyFinancialChanged"
);
const { AccountRepository } = await import(
  "../../src/repositories/account.repository"
);
const { FinanceSettingsRepository } = await import(
  "../../src/repositories/finance-settings.repository"
);
const { SubcategoryRepository } = await import(
  "../../src/repositories/subcategory.repository"
);
const { TransactionRepository } = await import(
  "../../src/repositories/transaction.repository"
);

function makeEvent(before: unknown, after: unknown) {
  return {
    params: { companyId: "company-1" },
    data: {
      before: before ? { exists: true, data: () => before } : { exists: false },
      after: after ? { exists: true, data: () => after } : { exists: false },
    },
  } as any;
}

const baseCompany = { displayName: "Empresa X" };

describe("onCompanyFinancialChanged", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(FinanceSettingsRepository.getGeneral).mockResolvedValue({
      defaultReceivableAccountId: "acc-1",
    });
    vi.mocked(TransactionRepository.listByGroupId).mockResolvedValue([]);
    vi.mocked(AccountRepository.getById).mockResolvedValue({
      accountId: "acc-1",
      name: "Conta Principal",
    } as any);
    vi.mocked(SubcategoryRepository.findOrCreate).mockResolvedValue({
      subcategoryId: "sub-1",
      categoryType: "receitaRecorrente",
      name: "MRR",
    } as any);
  });

  it("does nothing when the company was deleted", async () => {
    await onCompanyFinancialChanged(makeEvent(baseCompany, undefined));
    expect(FinanceSettingsRepository.getGeneral).not.toHaveBeenCalled();
  });

  it("does nothing when financial data is unchanged", async () => {
    const company = { ...baseCompany, financial: { contractType: "mrr" as const } };
    await onCompanyFinancialChanged(makeEvent(company, company));
    expect(FinanceSettingsRepository.getGeneral).not.toHaveBeenCalled();
  });

  it("does nothing on a brand-new company with no financial data", async () => {
    await onCompanyFinancialChanged(makeEvent(undefined, baseCompany));
    expect(FinanceSettingsRepository.getGeneral).not.toHaveBeenCalled();
  });

  it("warns and skips when no default receivable account is configured", async () => {
    vi.mocked(FinanceSettingsRepository.getGeneral).mockResolvedValueOnce({});
    await onCompanyFinancialChanged(
      makeEvent(baseCompany, {
        ...baseCompany,
        financial: { contractType: "mrr" },
      }),
    );
    expect(AccountRepository.getById).not.toHaveBeenCalled();
  });

  it("warns and skips when the configured account no longer exists", async () => {
    vi.mocked(AccountRepository.getById).mockRejectedValueOnce(
      new Error("gone"),
    );
    await onCompanyFinancialChanged(
      makeEvent(baseCompany, {
        ...baseCompany,
        financial: { contractType: "mrr" },
      }),
    );
    expect(TransactionRepository.save).not.toHaveBeenCalled();
  });

  it("generates 12 open-ended mrr occurrences when there is no endDate", async () => {
    await onCompanyFinancialChanged(
      makeEvent(baseCompany, {
        ...baseCompany,
        financial: {
          contractType: "mrr",
          mrr: {
            monthlyValue: 500,
            paymentMethod: "pix",
            dueDay: 10,
            startDate: Date.UTC(2026, 0, 1),
          },
        },
      }),
    );
    expect(TransactionRepository.save).toHaveBeenCalledTimes(12);
    expect(TransactionRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        groupId: "company-1-mrr",
        amount: 500,
        companyName: "Empresa X",
        isRecurring: true,
      }),
    );
  });

  it("caps mrr occurrences based on the contract's endDate", async () => {
    await onCompanyFinancialChanged(
      makeEvent(baseCompany, {
        ...baseCompany,
        financial: {
          contractType: "mrr",
          mrr: {
            monthlyValue: 500,
            paymentMethod: "pix",
            dueDay: 10,
            startDate: Date.UTC(2026, 0, 1),
            endDate: Date.UTC(2026, 2, 1),
          },
        },
      }),
    );
    expect(TransactionRepository.save).toHaveBeenCalledTimes(3);
    expect(TransactionRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ isRecurring: false }),
    );
  });

  it("generates a single occurrence for an à vista tcv contract", async () => {
    await onCompanyFinancialChanged(
      makeEvent(baseCompany, {
        ...baseCompany,
        financial: {
          contractType: "tcv",
          tcv: {
            totalValue: 1200,
            paymentType: "avista",
            startDate: Date.UTC(2026, 0, 1),
            endDate: Date.UTC(2026, 0, 1),
          },
        },
      }),
    );
    expect(TransactionRepository.save).toHaveBeenCalledTimes(1);
    expect(TransactionRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 1200, groupId: "company-1-tcv" }),
    );
  });

  it("splits an installment tcv contract without a fixed installmentValue", async () => {
    await onCompanyFinancialChanged(
      makeEvent(baseCompany, {
        ...baseCompany,
        financial: {
          contractType: "tcv",
          tcv: {
            totalValue: 1000,
            paymentType: "parcelado",
            installments: 3,
            startDate: Date.UTC(2026, 0, 1),
            endDate: Date.UTC(2026, 2, 1),
          },
        },
      }),
    );
    expect(TransactionRepository.save).toHaveBeenCalledTimes(3);
    const calls = vi.mocked(TransactionRepository.save).mock.calls;
    expect(calls[0][0]).toMatchObject({ amount: 333.33 });
    expect(calls[2][0]).toMatchObject({ amount: 333.34 });
  });

  it("uses a fixed installmentValue for a parcelado tcv contract when given", async () => {
    await onCompanyFinancialChanged(
      makeEvent(baseCompany, {
        ...baseCompany,
        financial: {
          contractType: "tcv",
          tcv: {
            totalValue: 900,
            paymentType: "parcelado",
            installments: 3,
            installmentValue: 300,
            startDate: Date.UTC(2026, 0, 1),
            endDate: Date.UTC(2026, 2, 1),
          },
        },
      }),
    );
    const calls = vi.mocked(TransactionRepository.save).mock.calls;
    expect(calls.every((c) => (c[0] as any).amount === 300)).toBe(true);
  });

  it("clears the previous contract type's group when switching from mrr to tcv", async () => {
    vi.mocked(TransactionRepository.listByGroupId).mockImplementation(
      async (groupId: string) =>
        groupId === "company-1-mrr"
          ? [{ transactionId: "old-mrr", installmentIndex: 1, status: "previsto" } as any]
          : [],
    );
    await onCompanyFinancialChanged(
      makeEvent(
        { ...baseCompany, financial: { contractType: "mrr", mrr: { monthlyValue: 100, paymentMethod: "pix", dueDay: 5, startDate: Date.UTC(2025, 0, 1) } } },
        {
          ...baseCompany,
          financial: {
            contractType: "tcv",
            tcv: { totalValue: 500, paymentType: "avista", startDate: Date.UTC(2026, 0, 1), endDate: Date.UTC(2026, 0, 1) },
          },
        },
      ),
    );
    expect(TransactionRepository.delete).toHaveBeenCalledWith("old-mrr");
  });

  it("clears both groups when the contract is removed entirely", async () => {
    vi.mocked(TransactionRepository.listByGroupId).mockResolvedValue([
      { transactionId: "stale", installmentIndex: 1, status: "previsto" } as any,
    ]);
    await onCompanyFinancialChanged(
      makeEvent(
        { ...baseCompany, financial: { contractType: "mrr", mrr: { monthlyValue: 100, paymentMethod: "pix", dueDay: 5, startDate: Date.UTC(2025, 0, 1) } } },
        { ...baseCompany, financial: {} },
      ),
    );
    expect(TransactionRepository.delete).toHaveBeenCalledTimes(2);
    expect(SubcategoryRepository.findOrCreate).not.toHaveBeenCalled();
  });

  it("defaults paymentMethod to pix when the contract doesn't specify one", async () => {
    await onCompanyFinancialChanged(
      makeEvent(baseCompany, {
        ...baseCompany,
        financial: {
          contractType: "mrr",
          mrr: { monthlyValue: 100, dueDay: 5, startDate: Date.UTC(2026, 0, 1), endDate: Date.UTC(2026, 0, 1) } as any,
        },
      }),
    );
    expect(TransactionRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ paymentMethod: "pix" }),
    );
  });
});
