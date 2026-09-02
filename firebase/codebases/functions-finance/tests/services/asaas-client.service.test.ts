import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AsaasClientService } from "../../src/services/asaas-client.service";

describe("AsaasClientService.listFinancialTransactions", () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.ASAAS_API_KEY;

  beforeEach(() => {
    process.env.ASAAS_API_KEY = "test-api-key";
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.ASAAS_API_KEY;
    } else {
      process.env.ASAAS_API_KEY = originalApiKey;
    }
    vi.restoreAllMocks();
  });

  it("lança erro quando ASAAS_API_KEY não está configurada", async () => {
    delete process.env.ASAAS_API_KEY;

    await expect(
      AsaasClientService.listFinancialTransactions("sandbox", {
        startDate: "2026-08-01",
        finishDate: "2026-08-31",
      }),
    ).rejects.toThrow(/ASAAS_API_KEY/);
  });

  it("chama a base URL de sandbox com access_token e datas corretas", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ hasMore: false, data: [] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await AsaasClientService.listFinancialTransactions("sandbox", {
      startDate: "2026-08-01",
      finishDate: "2026-08-31",
    });

    const [calledUrl, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(calledUrl.origin + calledUrl.pathname).toBe(
      "https://api-sandbox.asaas.com/v3/financialTransactions",
    );
    expect(calledUrl.searchParams.get("startDate")).toBe("2026-08-01");
    expect(calledUrl.searchParams.get("finishDate")).toBe("2026-08-31");
    expect(calledUrl.searchParams.get("offset")).toBe("0");
    expect((init.headers as Record<string, string>).access_token).toBe(
      "test-api-key",
    );
  });

  it("chama a base URL de produção quando o ambiente é production", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ hasMore: false, data: [] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await AsaasClientService.listFinancialTransactions("production", {
      startDate: "2026-08-01",
      finishDate: "2026-08-31",
    });

    const [calledUrl] = fetchMock.mock.calls[0] as [URL];
    expect(calledUrl.origin).toBe("https://api.asaas.com");
  });

  it("pagina via hasMore/offset e junta os itens de todas as páginas", async () => {
    const fetchMock = vi.fn();
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        hasMore: true,
        data: [{ id: "txn_1", value: 100, type: "PAYMENT_RECEIVED", date: "2026-08-01" }],
      }),
    });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        hasMore: false,
        data: [{ id: "txn_2", value: -10, type: "TRANSFER_FEE", date: "2026-08-02" }],
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const items = await AsaasClientService.listFinancialTransactions("sandbox", {
      startDate: "2026-08-01",
      finishDate: "2026-08-31",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(items.map((i) => i.id)).toEqual(["txn_1", "txn_2"]);
    const secondUrl = new URL(fetchMock.mock.calls[1][0] as string);
    expect(secondUrl.searchParams.get("offset")).toBe("100");
  });

  it("lança erro quando a API responde com falha", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => "Invalid access_token",
    }) as unknown as typeof fetch;

    await expect(
      AsaasClientService.listFinancialTransactions("sandbox", {
        startDate: "2026-08-01",
        finishDate: "2026-08-31",
      }),
    ).rejects.toThrow(/Asaas \/financialTransactions falhou \(401\)/);
  });
});
