import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/finance-settings.repository", () => ({
  FinanceSettingsRepository: { getProLabore: vi.fn() },
}));

import { getProLaboreSettingsHandler } from "../../src/handlers/getProLaboreSettings";
import { FinanceSettingsRepository } from "../../src/repositories/finance-settings.repository";
import { requireAccess } from "functions-shared";

function makeReq(data: unknown = {}) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("getProLaboreSettingsHandler", () => {
  beforeEach(() => {
    vi.mocked(FinanceSettingsRepository.getProLabore).mockResolvedValue({
      percentage: 10,
      accountId: "acc-1",
      dueDay: 5,
      updatedAt: 111,
    });
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(
      getProLaboreSettingsHandler(makeReq()),
    ).rejects.toMatchObject({ code: "permission-denied" });
    expect(FinanceSettingsRepository.getProLabore).not.toHaveBeenCalled();
  });

  it("checks access with admin level and manage-finance permission", async () => {
    await getProLaboreSettingsHandler(makeReq());
    expect(requireAccess).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        minAccessLevel: "admin",
        permissions: ["manage-finance"],
      }),
    );
  });

  it("returns the repository result as-is", async () => {
    const result = await getProLaboreSettingsHandler(makeReq());
    expect(result).toEqual({
      percentage: 10,
      accountId: "acc-1",
      dueDay: 5,
      updatedAt: 111,
    });
  });

  it("returns an empty settings object when pró-labore was never configured", async () => {
    vi.mocked(FinanceSettingsRepository.getProLabore).mockResolvedValueOnce(
      {},
    );
    const result = await getProLaboreSettingsHandler(makeReq());
    expect(result).toEqual({});
  });

  it("propagates a repository failure", async () => {
    vi.mocked(FinanceSettingsRepository.getProLabore).mockRejectedValueOnce(
      new Error("firestore down"),
    );
    await expect(getProLaboreSettingsHandler(makeReq())).rejects.toThrow(
      "firestore down",
    );
  });
});
