import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/recurring-account.repository", () => ({
  RecurringAccountRepository: { delete: vi.fn() },
}));
vi.mock("../../src/repositories/transaction.repository", () => ({
  TransactionRepository: {
    listByGroupId: vi.fn(),
    save: vi.fn(),
    delete: vi.fn(),
  },
}));

import { deleteRecurringAccountHandler } from "../../src/handlers/deleteRecurringAccount";
import { RecurringAccountRepository } from "../../src/repositories/recurring-account.repository";
import { TransactionRepository } from "../../src/repositories/transaction.repository";
import { requireAccess } from "functions-shared";

function makeReq(data: unknown) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("deleteRecurringAccountHandler", () => {
  beforeEach(() => {
    vi.mocked(RecurringAccountRepository.delete).mockResolvedValue({
      recurringAccountId: "rec-1",
      type: "saida",
      category: "despesa",
      accountId: "acc-1",
      accountName: "Conta Principal",
      paymentMethod: "pix",
    } as any);
    vi.mocked(TransactionRepository.listByGroupId).mockResolvedValue([]);
    vi.mocked(TransactionRepository.delete).mockResolvedValue(undefined as any);
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(
      deleteRecurringAccountHandler(makeReq({ recurringAccountId: "rec-1" })),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("rejects a missing recurringAccountId", async () => {
    await expect(
      deleteRecurringAccountHandler(makeReq({})),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("rejects an empty recurringAccountId", async () => {
    await expect(
      deleteRecurringAccountHandler(makeReq({ recurringAccountId: "" })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("propagates a not-found error from the repository", async () => {
    vi.mocked(RecurringAccountRepository.delete).mockRejectedValueOnce(
      new HttpsError("not-found", "Cadastro não encontrado."),
    );
    await expect(
      deleteRecurringAccountHandler(makeReq({ recurringAccountId: "missing" })),
    ).rejects.toMatchObject({ code: "not-found" });
  });

  it("deletes the cadastro and returns it", async () => {
    const result = await deleteRecurringAccountHandler(
      makeReq({ recurringAccountId: "rec-1" }),
    );
    expect(RecurringAccountRepository.delete).toHaveBeenCalledWith("rec-1");
    expect(result).toMatchObject({ recurringAccountId: "rec-1" });
  });

  it("clears future previsto transactions in the group, keeping realizado ones", async () => {
    vi.mocked(TransactionRepository.listByGroupId).mockResolvedValueOnce([
      { transactionId: "t-previsto", installmentIndex: 1, status: "previsto" } as any,
      { transactionId: "t-realizado", installmentIndex: 2, status: "realizado" } as any,
    ]);
    await deleteRecurringAccountHandler(makeReq({ recurringAccountId: "rec-1" }));
    expect(TransactionRepository.delete).toHaveBeenCalledWith("t-previsto");
    expect(TransactionRepository.delete).not.toHaveBeenCalledWith(
      "t-realizado",
    );
  });

  it("does nothing to the transaction group when there is nothing to reconcile", async () => {
    await deleteRecurringAccountHandler(makeReq({ recurringAccountId: "rec-1" }));
    expect(TransactionRepository.delete).not.toHaveBeenCalled();
    expect(TransactionRepository.save).not.toHaveBeenCalled();
  });
});
