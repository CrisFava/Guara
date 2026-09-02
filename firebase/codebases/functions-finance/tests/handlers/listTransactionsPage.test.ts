import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/transaction.repository", () => ({
  TransactionRepository: { listPage: vi.fn() },
}));

import { listTransactionsPageHandler } from "../../src/handlers/listTransactionsPage";
import { TransactionRepository } from "../../src/repositories/transaction.repository";
import { requireAccess } from "functions-shared";

function makeReq(data: unknown = {}) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("listTransactionsPageHandler", () => {
  beforeEach(() => {
    vi.mocked(TransactionRepository.listPage).mockResolvedValue({
      items: [{ transactionId: "txn-1" }],
      nextCursor: null,
    } as any);
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(
      listTransactionsPageHandler(makeReq()),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("rejects an invalid filter value", async () => {
    await expect(
      listTransactionsPageHandler(makeReq({ filters: { type: "invalido" } })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("defaults limit to 30 and forwards cursor/filters", async () => {
    const result = await listTransactionsPageHandler(
      makeReq({
        cursor: "abc",
        filters: { type: "saida", status: "atrasado" },
      }),
    );

    expect(TransactionRepository.listPage).toHaveBeenCalledWith({
      cursor: "abc",
      limit: 30,
      filters: { type: "saida", status: "atrasado" },
    });
    expect(result).toEqual({
      items: [{ transactionId: "txn-1" }],
      nextCursor: null,
    });
  });
});
