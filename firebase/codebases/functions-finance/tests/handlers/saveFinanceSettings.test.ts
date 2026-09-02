import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/finance-settings.repository", () => ({
  FinanceSettingsRepository: { saveGeneral: vi.fn() },
}));

import { saveFinanceSettingsHandler } from "../../src/handlers/saveFinanceSettings";
import { FinanceSettingsRepository } from "../../src/repositories/finance-settings.repository";
import { requireAccess } from "functions-shared";

function makeReq(data: unknown) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("saveFinanceSettingsHandler", () => {
  beforeEach(() => {
    vi.mocked(FinanceSettingsRepository.saveGeneral).mockImplementation(
      async (data: any) => ({ ...data, updatedAt: 999 }),
    );
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(
      saveFinanceSettingsHandler(makeReq({})),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("accepts an empty payload, saving both fields as undefined", async () => {
    const result = await saveFinanceSettingsHandler(makeReq({}));
    expect(FinanceSettingsRepository.saveGeneral).toHaveBeenCalledWith({
      defaultReceivableAccountId: undefined,
      defaultAsaasAccountId: undefined,
    });
    expect(result).toMatchObject({ updatedAt: 999 });
  });

  it("rejects a non-string defaultReceivableAccountId", async () => {
    await expect(
      saveFinanceSettingsHandler(
        makeReq({ defaultReceivableAccountId: 123 }),
      ),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("rejects a non-string defaultAsaasAccountId", async () => {
    await expect(
      saveFinanceSettingsHandler(makeReq({ defaultAsaasAccountId: true })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("treats null as unset for both fields", async () => {
    await saveFinanceSettingsHandler(
      makeReq({ defaultReceivableAccountId: null, defaultAsaasAccountId: null }),
    );
    expect(FinanceSettingsRepository.saveGeneral).toHaveBeenCalledWith({
      defaultReceivableAccountId: undefined,
      defaultAsaasAccountId: undefined,
    });
  });

  it("treats an empty string as unset for both fields", async () => {
    await saveFinanceSettingsHandler(
      makeReq({ defaultReceivableAccountId: "", defaultAsaasAccountId: "" }),
    );
    expect(FinanceSettingsRepository.saveGeneral).toHaveBeenCalledWith({
      defaultReceivableAccountId: undefined,
      defaultAsaasAccountId: undefined,
    });
  });

  it("saves both account ids when provided", async () => {
    await saveFinanceSettingsHandler(
      makeReq({
        defaultReceivableAccountId: "acc-1",
        defaultAsaasAccountId: "asaas-1",
      }),
    );
    expect(FinanceSettingsRepository.saveGeneral).toHaveBeenCalledWith({
      defaultReceivableAccountId: "acc-1",
      defaultAsaasAccountId: "asaas-1",
    });
  });

  it("saves only defaultReceivableAccountId when defaultAsaasAccountId is omitted", async () => {
    await saveFinanceSettingsHandler(
      makeReq({ defaultReceivableAccountId: "acc-only" }),
    );
    expect(FinanceSettingsRepository.saveGeneral).toHaveBeenCalledWith({
      defaultReceivableAccountId: "acc-only",
      defaultAsaasAccountId: undefined,
    });
  });

  it("returns the repository's post-save read", async () => {
    vi.mocked(FinanceSettingsRepository.saveGeneral).mockResolvedValueOnce({
      defaultReceivableAccountId: "acc-1",
      updatedAt: 555,
    });
    const result = await saveFinanceSettingsHandler(
      makeReq({ defaultReceivableAccountId: "acc-1" }),
    );
    expect(result).toEqual({
      defaultReceivableAccountId: "acc-1",
      updatedAt: 555,
    });
  });
});
