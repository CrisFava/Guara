import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase-functions/scheduler", () => ({
  onSchedule: (_config: unknown, handler: () => Promise<void>) => handler,
}));
vi.mock("../../src/repositories/account.repository", () => ({
  AccountRepository: { getById: vi.fn() },
}));
vi.mock("../../src/repositories/finance-settings.repository", () => ({
  FinanceSettingsRepository: { getProLabore: vi.fn() },
}));
vi.mock("../../src/repositories/subcategory.repository", () => ({
  SubcategoryRepository: { findOrCreate: vi.fn() },
}));
vi.mock("../../src/repositories/transaction.repository", () => ({
  TransactionRepository: {
    listByAccrualRange: vi.fn(),
    listByGroupId: vi.fn(),
    save: vi.fn(),
    delete: vi.fn(),
  },
}));

const { computeMonthlyProLabore } = await import(
  "../../src/triggers/computeMonthlyProLabore.scheduler"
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

const NOW = Date.UTC(2026, 2, 1, 6, 0, 0); // Mar 1, 2026 -> closes Feb/2026

function txn(overrides: Record<string, unknown>) {
  return {
    transactionId: "t",
    installmentIndex: undefined,
    amount: 0,
    status: "realizado",
    type: "entrada",
    category: "receita",
    ...overrides,
  };
}

describe("computeMonthlyProLabore (scheduler)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.mocked(FinanceSettingsRepository.getProLabore).mockResolvedValue({
      percentage: 10,
      accountId: "acc-1",
      dueDay: 5,
    });
    vi.mocked(TransactionRepository.listByAccrualRange).mockResolvedValue([]);
    vi.mocked(TransactionRepository.listByGroupId).mockResolvedValue([]);
    vi.mocked(AccountRepository.getById).mockResolvedValue({
      accountId: "acc-1",
      name: "Conta Principal",
    } as any);
    vi.mocked(SubcategoryRepository.findOrCreate).mockResolvedValue({
      subcategoryId: "sub-pl",
      categoryType: "proLabore",
      name: "Pró-labore",
    } as any);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("skips entirely when no percentage is configured", async () => {
    vi.mocked(FinanceSettingsRepository.getProLabore).mockResolvedValueOnce({
      accountId: "acc-1",
    });
    await computeMonthlyProLabore();
    expect(TransactionRepository.listByAccrualRange).not.toHaveBeenCalled();
  });

  it("skips entirely when no accountId is configured", async () => {
    vi.mocked(FinanceSettingsRepository.getProLabore).mockResolvedValueOnce({
      percentage: 10,
    });
    await computeMonthlyProLabore();
    expect(TransactionRepository.listByAccrualRange).not.toHaveBeenCalled();
  });

  it("skips when percentage is zero", async () => {
    vi.mocked(FinanceSettingsRepository.getProLabore).mockResolvedValueOnce({
      percentage: 0,
      accountId: "acc-1",
    });
    await computeMonthlyProLabore();
    expect(TransactionRepository.listByAccrualRange).not.toHaveBeenCalled();
  });

  it("queries the previous calendar month's accrual range", async () => {
    await computeMonthlyProLabore();
    expect(TransactionRepository.listByAccrualRange).toHaveBeenCalledWith(
      Date.UTC(2026, 1, 1),
      Date.UTC(2026, 2, 1),
    );
  });

  it("computes profit as realizado receitas minus realizado despesas (10%)", async () => {
    vi.mocked(TransactionRepository.listByAccrualRange).mockResolvedValueOnce([
      txn({ type: "entrada", status: "realizado", amount: 1000, category: "receita" }),
      txn({ type: "saida", status: "realizado", amount: 400, category: "despesa" }),
    ]);
    await computeMonthlyProLabore();
    expect(TransactionRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 60 }),
    );
  });

  it("excludes proLabore-category expenses from the despesas total", async () => {
    vi.mocked(TransactionRepository.listByAccrualRange).mockResolvedValueOnce([
      txn({ type: "entrada", status: "realizado", amount: 1000 }),
      txn({ type: "saida", status: "realizado", amount: 300, category: "proLabore" }),
    ]);
    await computeMonthlyProLabore();
    // despesas ignored -> lucro = 1000 -> amount = 100
    expect(TransactionRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 100 }),
    );
  });

  it("ignores previsto transactions on both sides", async () => {
    vi.mocked(TransactionRepository.listByAccrualRange).mockResolvedValueOnce([
      txn({ type: "entrada", status: "previsto", amount: 5000 }),
      txn({ type: "saida", status: "previsto", amount: 5000 }),
      txn({ type: "entrada", status: "realizado", amount: 200 }),
    ]);
    await computeMonthlyProLabore();
    expect(TransactionRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 20 }),
    );
  });

  it("clamps profit to zero and skips creating a transaction when despesas exceed receitas", async () => {
    vi.mocked(TransactionRepository.listByAccrualRange).mockResolvedValueOnce([
      txn({ type: "entrada", status: "realizado", amount: 100 }),
      txn({ type: "saida", status: "realizado", amount: 500 }),
    ]);
    await computeMonthlyProLabore();
    expect(TransactionRepository.save).not.toHaveBeenCalled();
  });

  it("skips and warns when the configured account no longer exists", async () => {
    vi.mocked(TransactionRepository.listByAccrualRange).mockResolvedValueOnce([
      txn({ type: "entrada", status: "realizado", amount: 1000 }),
    ]);
    vi.mocked(AccountRepository.getById).mockRejectedValueOnce(
      new Error("not-found"),
    );
    await computeMonthlyProLabore();
    expect(SubcategoryRepository.findOrCreate).not.toHaveBeenCalled();
    expect(TransactionRepository.save).not.toHaveBeenCalled();
  });

  it("rounds the computed amount to 2 decimal places", async () => {
    vi.mocked(FinanceSettingsRepository.getProLabore).mockResolvedValueOnce({
      percentage: 33.33,
      accountId: "acc-1",
      dueDay: 5,
    });
    vi.mocked(TransactionRepository.listByAccrualRange).mockResolvedValueOnce([
      txn({ type: "entrada", status: "realizado", amount: 100 }),
    ]);
    await computeMonthlyProLabore();
    const [payload] = vi.mocked(TransactionRepository.save).mock.calls[0];
    expect(Number.isInteger((payload as any).amount * 100)).toBe(true);
  });

  it("defaults dueDay to 5 when not configured", async () => {
    vi.mocked(FinanceSettingsRepository.getProLabore).mockResolvedValueOnce({
      percentage: 10,
      accountId: "acc-1",
    });
    vi.mocked(TransactionRepository.listByAccrualRange).mockResolvedValueOnce([
      txn({ type: "entrada", status: "realizado", amount: 1000 }),
    ]);
    await computeMonthlyProLabore();
    expect(TransactionRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ dueDate: Date.UTC(2026, 2, 5, 12) }),
    );
  });

  it("builds the reconcile groupId from the closed year-month", async () => {
    vi.mocked(TransactionRepository.listByAccrualRange).mockResolvedValueOnce([
      txn({ type: "entrada", status: "realizado", amount: 1000 }),
    ]);
    await computeMonthlyProLabore();
    expect(TransactionRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: "pro-labore-2026-02" }),
    );
  });

  it("clears the group's previsto transaction when profit is zero and one already existed", async () => {
    vi.mocked(TransactionRepository.listByAccrualRange).mockResolvedValueOnce([]);
    vi.mocked(TransactionRepository.listByGroupId).mockResolvedValueOnce([
      { transactionId: "old-previsto", installmentIndex: 1, status: "previsto" } as any,
    ]);
    await computeMonthlyProLabore();
    expect(TransactionRepository.delete).toHaveBeenCalledWith("old-previsto");
  });
});
