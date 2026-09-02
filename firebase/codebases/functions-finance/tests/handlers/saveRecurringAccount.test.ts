import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/account.repository", () => ({
  AccountRepository: { getById: vi.fn() },
}));
vi.mock("../../src/repositories/subcategory.repository", () => ({
  SubcategoryRepository: { getById: vi.fn() },
}));
vi.mock("../../src/repositories/recurring-account.repository", () => ({
  RecurringAccountRepository: { save: vi.fn() },
}));
vi.mock("../../src/repositories/transaction.repository", () => ({
  TransactionRepository: {
    listByGroupId: vi.fn(),
    save: vi.fn(),
    delete: vi.fn(),
  },
}));

import { saveRecurringAccountHandler } from "../../src/handlers/saveRecurringAccount";
import { AccountRepository } from "../../src/repositories/account.repository";
import { SubcategoryRepository } from "../../src/repositories/subcategory.repository";
import { RecurringAccountRepository } from "../../src/repositories/recurring-account.repository";
import { TransactionRepository } from "../../src/repositories/transaction.repository";
import { CompanyRepository, requireAccess } from "functions-shared";

function makeReq(data: unknown) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

const validData = {
  type: "saida",
  category: "despesa",
  amount: 100,
  paymentMethod: "pix",
  accountId: "acc-1",
  day: 10,
  startMonth: Date.UTC(2026, 0, 1),
  isRecurring: true,
};

describe("saveRecurringAccountHandler", () => {
  beforeEach(() => {
    vi.mocked(AccountRepository.getById).mockResolvedValue({
      accountId: "acc-1",
      name: "Conta Principal",
    } as any);
    vi.mocked(SubcategoryRepository.getById).mockResolvedValue({
      subcategoryId: "sub-1",
      categoryType: "despesa",
      name: "Sub 1",
    } as any);
    vi.mocked(CompanyRepository.getCompanyResumeById).mockResolvedValue({
      companyId: "company-1",
      displayName: "Empresa X",
    } as any);
    vi.mocked(RecurringAccountRepository.save).mockImplementation(
      async (input: any) => ({
        ...input,
        recurringAccountId: input.recurringAccountId ?? "rec-1",
      }),
    );
    vi.mocked(TransactionRepository.listByGroupId).mockResolvedValue([]);
    vi.mocked(TransactionRepository.save).mockImplementation(
      async (input: any) => ({ ...input, transactionId: "txn-gen" }),
    );
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(
      saveRecurringAccountHandler(makeReq(validData)),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("rejects a missing accountId", async () => {
    const { accountId, ...rest } = validData;
    await expect(
      saveRecurringAccountHandler(makeReq(rest)),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("rejects isRecurring=true combined with an endMonth", async () => {
    await expect(
      saveRecurringAccountHandler(
        makeReq({
          ...validData,
          isRecurring: true,
          endMonth: Date.UTC(2026, 5, 1),
        }),
      ),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("rejects isRecurring=false without an endMonth", async () => {
    await expect(
      saveRecurringAccountHandler(
        makeReq({ ...validData, isRecurring: false, endMonth: undefined }),
      ),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("rejects an endMonth before startMonth", async () => {
    await expect(
      saveRecurringAccountHandler(
        makeReq({
          ...validData,
          isRecurring: false,
          startMonth: Date.UTC(2026, 5, 1),
          endMonth: Date.UTC(2026, 0, 1),
        }),
      ),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("rejects when the subcategory doesn't belong to the selected category", async () => {
    vi.mocked(SubcategoryRepository.getById).mockResolvedValueOnce({
      subcategoryId: "sub-1",
      categoryType: "custo",
      name: "Servidores",
    } as any);
    await expect(
      saveRecurringAccountHandler(
        makeReq({ ...validData, subcategoryId: "sub-1" }),
      ),
    ).rejects.toMatchObject({ code: "invalid-argument" });
    expect(RecurringAccountRepository.save).not.toHaveBeenCalled();
  });

  it("generates 24 open-ended occurrences for an isRecurring=true cadastro", async () => {
    await saveRecurringAccountHandler(makeReq(validData));
    expect(TransactionRepository.save).toHaveBeenCalledTimes(24);
  });

  it("generates a single occurrence when startMonth equals endMonth", async () => {
    await saveRecurringAccountHandler(
      makeReq({
        ...validData,
        isRecurring: false,
        endMonth: validData.startMonth,
      }),
    );
    expect(TransactionRepository.save).toHaveBeenCalledTimes(1);
  });

  it("generates one occurrence per month across a fixed range", async () => {
    await saveRecurringAccountHandler(
      makeReq({
        ...validData,
        isRecurring: false,
        startMonth: Date.UTC(2026, 0, 1),
        endMonth: Date.UTC(2026, 3, 1),
      }),
    );
    expect(TransactionRepository.save).toHaveBeenCalledTimes(4);
  });

  it("resolves the company by id, preferring its displayName", async () => {
    await saveRecurringAccountHandler(
      makeReq({
        ...validData,
        companyId: "company-1",
        companyName: "ignored free text",
      }),
    );
    expect(CompanyRepository.getCompanyResumeById).toHaveBeenCalledWith(
      "company-1",
    );
    expect(RecurringAccountRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ companyName: "Empresa X" }),
    );
  });

  it("keeps a free-text companyName when no companyId is given", async () => {
    await saveRecurringAccountHandler(
      makeReq({ ...validData, companyName: "Cliente avulso" }),
    );
    expect(CompanyRepository.getCompanyResumeById).not.toHaveBeenCalled();
    expect(RecurringAccountRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ companyName: "Cliente avulso" }),
    );
  });

  it("does not enrich with subcategory data when subcategoryId is omitted", async () => {
    await saveRecurringAccountHandler(makeReq(validData));
    expect(SubcategoryRepository.getById).not.toHaveBeenCalled();
    expect(RecurringAccountRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        subcategoryId: undefined,
        subcategoryName: undefined,
      }),
    );
  });

  it("only creates transactions still missing, skipping unchanged previsto ones", async () => {
    vi.mocked(TransactionRepository.listByGroupId).mockResolvedValueOnce([
      {
        transactionId: "existing-1",
        installmentIndex: 1,
        amount: 100,
        dueDate: Date.UTC(2026, 0, 10, 12),
        accrualDate: Date.UTC(2026, 0, 1),
        status: "previsto",
      } as any,
    ]);
    await saveRecurringAccountHandler(
      makeReq({
        ...validData,
        isRecurring: false,
        startMonth: Date.UTC(2026, 0, 1),
        endMonth: Date.UTC(2026, 0, 1),
      }),
    );
    expect(TransactionRepository.save).not.toHaveBeenCalled();
  });

  it("propagates a repository save failure", async () => {
    vi.mocked(RecurringAccountRepository.save).mockRejectedValueOnce(
      new Error("firestore down"),
    );
    await expect(
      saveRecurringAccountHandler(makeReq(validData)),
    ).rejects.toThrow("firestore down");
  });
});
