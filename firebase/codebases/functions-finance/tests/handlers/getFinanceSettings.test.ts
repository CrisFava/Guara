import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/finance-settings.repository", () => ({
  FinanceSettingsRepository: { getGeneral: vi.fn() },
}));

import { getFinanceSettingsHandler } from "../../src/handlers/getFinanceSettings";
import { FinanceSettingsRepository } from "../../src/repositories/finance-settings.repository";
import { requireAccess } from "functions-shared";

function makeReq(data: unknown = {}) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("getFinanceSettingsHandler", () => {
  beforeEach(() => {
    vi.mocked(FinanceSettingsRepository.getGeneral).mockResolvedValue({
      defaultReceivableAccountId: "acc-1",
      defaultAsaasAccountId: "asaas-1",
      updatedAt: 123,
    });
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(getFinanceSettingsHandler(makeReq())).rejects.toMatchObject({
      code: "permission-denied",
    });
    expect(FinanceSettingsRepository.getGeneral).not.toHaveBeenCalled();
  });

  it("checks access with admin level and manage-settings permission", async () => {
    await getFinanceSettingsHandler(makeReq());
    expect(requireAccess).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        minAccessLevel: "admin",
        permissions: ["manage-settings"],
      }),
    );
  });

  it("returns the repository result as-is", async () => {
    const result = await getFinanceSettingsHandler(makeReq());
    expect(result).toEqual({
      defaultReceivableAccountId: "acc-1",
      defaultAsaasAccountId: "asaas-1",
      updatedAt: 123,
    });
  });

  it("returns an empty settings object when nothing was configured yet", async () => {
    vi.mocked(FinanceSettingsRepository.getGeneral).mockResolvedValueOnce({});
    const result = await getFinanceSettingsHandler(makeReq());
    expect(result).toEqual({});
  });

  it("propagates a repository failure", async () => {
    vi.mocked(FinanceSettingsRepository.getGeneral).mockRejectedValueOnce(
      new Error("firestore down"),
    );
    await expect(getFinanceSettingsHandler(makeReq())).rejects.toThrow(
      "firestore down",
    );
  });
});
