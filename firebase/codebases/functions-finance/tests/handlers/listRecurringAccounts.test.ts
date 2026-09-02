import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/recurring-account.repository", () => ({
  RecurringAccountRepository: { listAll: vi.fn() },
}));

import { listRecurringAccountsHandler } from "../../src/handlers/listRecurringAccounts";
import { RecurringAccountRepository } from "../../src/repositories/recurring-account.repository";
import { requireAccess } from "functions-shared";

function makeReq(data: unknown = {}) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("listRecurringAccountsHandler", () => {
  beforeEach(() => {
    vi.mocked(RecurringAccountRepository.listAll).mockResolvedValue([
      { recurringAccountId: "r1" } as any,
      { recurringAccountId: "r2" } as any,
    ]);
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(
      listRecurringAccountsHandler(makeReq()),
    ).rejects.toMatchObject({ code: "permission-denied" });
    expect(RecurringAccountRepository.listAll).not.toHaveBeenCalled();
  });

  it("checks access with admin level and manage-finance permission", async () => {
    await listRecurringAccountsHandler(makeReq());
    expect(requireAccess).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        minAccessLevel: "admin",
        permissions: ["manage-finance"],
      }),
    );
  });

  it("returns the repository's list as-is", async () => {
    const result = await listRecurringAccountsHandler(makeReq());
    expect(result).toEqual([
      { recurringAccountId: "r1" },
      { recurringAccountId: "r2" },
    ]);
  });

  it("returns an empty array when there is nothing registered", async () => {
    vi.mocked(RecurringAccountRepository.listAll).mockResolvedValueOnce([]);
    const result = await listRecurringAccountsHandler(makeReq());
    expect(result).toEqual([]);
  });

  it("propagates a repository failure", async () => {
    vi.mocked(RecurringAccountRepository.listAll).mockRejectedValueOnce(
      new Error("firestore down"),
    );
    await expect(listRecurringAccountsHandler(makeReq())).rejects.toThrow(
      "firestore down",
    );
  });
});
