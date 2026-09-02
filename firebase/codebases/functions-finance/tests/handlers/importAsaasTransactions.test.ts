import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

const mockImportAsaasFinancialTransactions = vi.fn();
vi.mock("../../src/services/asaas-import.service", () => ({
  importAsaasFinancialTransactions: mockImportAsaasFinancialTransactions,
}));

const { importAsaasTransactionsHandler } = await import(
  "../../src/handlers/importAsaasTransactions"
);
const { requireAccess } = await import("functions-shared");

function makeReq(data: unknown) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("importAsaasTransactionsHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockImportAsaasFinancialTransactions.mockResolvedValue({
      imported: 0,
      skipped: 0,
      total: 0,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("propaga erros de permissão do requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });

    await expect(
      importAsaasTransactionsHandler(makeReq({})),
    ).rejects.toMatchObject({ code: "permission-denied" });
    expect(mockImportAsaasFinancialTransactions).not.toHaveBeenCalled();
  });

  it("rejeita startDate/finishDate com tipo inválido", async () => {
    await expect(
      importAsaasTransactionsHandler(makeReq({ startDate: "not-a-number" })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("chama o service sem range quando startDate/finishDate não são enviados", async () => {
    await importAsaasTransactionsHandler(makeReq({}));

    expect(mockImportAsaasFinancialTransactions).toHaveBeenCalledWith(
      undefined,
    );
  });

  it("chama o service sem range quando req.data é undefined", async () => {
    await importAsaasTransactionsHandler(makeReq(undefined));

    expect(mockImportAsaasFinancialTransactions).toHaveBeenCalledWith(
      undefined,
    );
  });

  it("repassa startDate/finishDate quando ambos são enviados", async () => {
    await importAsaasTransactionsHandler(
      makeReq({ startDate: 1_700_000_000_000, finishDate: 1_700_100_000_000 }),
    );

    expect(mockImportAsaasFinancialTransactions).toHaveBeenCalledWith({
      startDate: 1_700_000_000_000,
      finishDate: 1_700_100_000_000,
    });
  });

  it("devolve o resumo retornado pelo service", async () => {
    mockImportAsaasFinancialTransactions.mockResolvedValueOnce({
      imported: 5,
      skipped: 2,
      total: 7,
    });

    const result = await importAsaasTransactionsHandler(makeReq({}));

    expect(result).toEqual({ imported: 5, skipped: 2, total: 7 });
  });
});
