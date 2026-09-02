import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGetEnvironment = vi.fn();
vi.mock("../../src/repositories/integration-settings.repository", () => ({
  IntegrationSettingsRepository: { getEnvironment: mockGetEnvironment },
}));

const mockGetGeneral = vi.fn();
vi.mock("../../src/repositories/finance-settings.repository", () => ({
  FinanceSettingsRepository: { getGeneral: mockGetGeneral },
}));

const mockGetAccountById = vi.fn();
vi.mock("../../src/repositories/account.repository", () => ({
  AccountRepository: { getById: mockGetAccountById },
}));

const mockFindOrCreateSubcategory = vi.fn();
vi.mock("../../src/repositories/subcategory.repository", () => ({
  SubcategoryRepository: { findOrCreate: mockFindOrCreateSubcategory },
}));

const mockFindByExternalId = vi.fn();
const mockSaveTransaction = vi.fn();
vi.mock("../../src/repositories/transaction.repository", () => ({
  TransactionRepository: {
    findByExternalId: mockFindByExternalId,
    save: mockSaveTransaction,
  },
}));

const mockListFinancialTransactions = vi.fn();
vi.mock("../../src/services/asaas-client.service", () => ({
  AsaasClientService: { listFinancialTransactions: mockListFinancialTransactions },
}));

const { importAsaasFinancialTransactions } = await import(
  "../../src/services/asaas-import.service"
);

describe("importAsaasFinancialTransactions", () => {
  const originalApiKey = process.env.ASAAS_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ASAAS_API_KEY = "test-api-key";
    mockGetEnvironment.mockResolvedValue({ environment: "sandbox" });
    mockGetGeneral.mockResolvedValue({ defaultAsaasAccountId: "account-1" });
    mockGetAccountById.mockResolvedValue({
      accountId: "account-1",
      name: "Conta Asaas",
    });
    mockFindOrCreateSubcategory.mockResolvedValue({
      subcategoryId: "sub-1",
      categoryType: "receitaVariavel",
      name: "Recebimentos Asaas",
    });
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.ASAAS_API_KEY;
    } else {
      process.env.ASAAS_API_KEY = originalApiKey;
    }
  });

  it("não faz nada quando ASAAS_API_KEY não está configurada", async () => {
    delete process.env.ASAAS_API_KEY;

    const result = await importAsaasFinancialTransactions();

    expect(result).toEqual({ imported: 0, skipped: 0, total: 0 });
    expect(mockGetEnvironment).not.toHaveBeenCalled();
  });

  it("não faz nada quando o ambiente Asaas não está configurado", async () => {
    mockGetEnvironment.mockResolvedValueOnce({});

    const result = await importAsaasFinancialTransactions();

    expect(result).toEqual({ imported: 0, skipped: 0, total: 0 });
    expect(mockListFinancialTransactions).not.toHaveBeenCalled();
  });

  it("não faz nada quando a conta padrão do Asaas não está configurada", async () => {
    mockGetGeneral.mockResolvedValueOnce({});

    const result = await importAsaasFinancialTransactions();

    expect(result).toEqual({ imported: 0, skipped: 0, total: 0 });
    expect(mockListFinancialTransactions).not.toHaveBeenCalled();
  });

  it("não faz nada quando a conta padrão configurada não existe mais", async () => {
    mockGetAccountById.mockRejectedValueOnce(new Error("not-found"));

    const result = await importAsaasFinancialTransactions();

    expect(result).toEqual({ imported: 0, skipped: 0, total: 0 });
    expect(mockListFinancialTransactions).not.toHaveBeenCalled();
  });

  it("filtra saídas (value <= 0) e importa só as entradas, deduplicando por externalId", async () => {
    mockListFinancialTransactions.mockResolvedValueOnce([
      { id: "txn_1", value: 150.5, type: "PAYMENT_RECEIVED", date: "2026-08-10", description: "Cobrança recebida" },
      { id: "txn_2", value: -20, type: "TRANSFER_FEE", date: "2026-08-11" },
      { id: "txn_3", value: 90, type: "PIX_TRANSACTION_CREDIT", date: "2026-08-12" },
    ]);
    mockFindByExternalId.mockImplementation(async (externalId: string) =>
      externalId === "asaas:txn_3" ? { transactionId: "existing-1" } : undefined,
    );
    mockSaveTransaction.mockResolvedValue({ transactionId: "new-1" });

    const result = await importAsaasFinancialTransactions();

    expect(result).toEqual({ imported: 1, skipped: 1, total: 2 });
    expect(mockSaveTransaction).toHaveBeenCalledTimes(1);
    expect(mockSaveTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "entrada",
        status: "realizado",
        category: "receitaVariavel",
        subcategoryId: "sub-1",
        subcategoryName: "Recebimentos Asaas",
        amount: 150.5,
        accountId: "account-1",
        accountName: "Conta Asaas",
        description: "Cobrança recebida",
        externalId: "asaas:txn_1",
        origin: "asaas",
        createdBy: "system:asaas-import",
      }),
    );
  });

  it("usa uma descrição alternativa baseada no type quando a Asaas não manda description", async () => {
    mockListFinancialTransactions.mockResolvedValueOnce([
      { id: "txn_1", value: 50, type: "PIX_TRANSACTION_CREDIT", date: "2026-08-10" },
    ]);
    mockFindByExternalId.mockResolvedValueOnce(undefined);
    mockSaveTransaction.mockResolvedValueOnce({ transactionId: "new-1" });

    await importAsaasFinancialTransactions();

    expect(mockSaveTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "Lançamento Asaas (PIX_TRANSACTION_CREDIT)",
      }),
    );
  });

  it("usa os últimos 90 dias como padrão quando nenhum range é passado", async () => {
    mockListFinancialTransactions.mockResolvedValueOnce([]);
    const now = Date.UTC(2026, 7, 31, 12);
    vi.useFakeTimers();
    vi.setSystemTime(now);

    await importAsaasFinancialTransactions();

    expect(mockListFinancialTransactions).toHaveBeenCalledWith("sandbox", {
      startDate: new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      finishDate: new Date(now).toISOString().slice(0, 10),
    });
    vi.useRealTimers();
  });

  it("usa o range explícito quando passado", async () => {
    mockListFinancialTransactions.mockResolvedValueOnce([]);

    await importAsaasFinancialTransactions({
      startDate: Date.UTC(2026, 0, 1),
      finishDate: Date.UTC(2026, 0, 31),
    });

    expect(mockListFinancialTransactions).toHaveBeenCalledWith("sandbox", {
      startDate: "2026-01-01",
      finishDate: "2026-01-31",
    });
  });
});
