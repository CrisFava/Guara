import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase-functions/scheduler", () => ({
  onSchedule: (_config: unknown, handler: () => Promise<void>) => handler,
}));

const mockImportAsaasFinancialTransactions = vi.fn();
vi.mock("../../src/services/asaas-import.service", () => ({
  importAsaasFinancialTransactions: mockImportAsaasFinancialTransactions,
}));

const { importAsaasTransactions } = await import(
  "../../src/triggers/importAsaasTransactions.scheduler"
);

describe("importAsaasTransactions (scheduler)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("chama o service com uma janela de 3 dias terminando agora", async () => {
    const now = Date.UTC(2026, 7, 20, 15, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(now);
    mockImportAsaasFinancialTransactions.mockResolvedValueOnce({
      imported: 2,
      skipped: 1,
      total: 3,
    });

    await importAsaasTransactions();

    expect(mockImportAsaasFinancialTransactions).toHaveBeenCalledWith({
      startDate: now - 3 * 24 * 60 * 60 * 1000,
      finishDate: now,
    });
  });
});
