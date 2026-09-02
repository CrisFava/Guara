import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/finance-settings.repository", () => ({
  FinanceSettingsRepository: { saveProLabore: vi.fn() },
}));

import { saveProLaboreSettingsHandler } from "../../src/handlers/saveProLaboreSettings";
import { FinanceSettingsRepository } from "../../src/repositories/finance-settings.repository";
import { requireAccess } from "functions-shared";

function makeReq(data: unknown) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

const validData = { percentage: 10, accountId: "acc-1", dueDay: 5 };

describe("saveProLaboreSettingsHandler", () => {
  beforeEach(() => {
    vi.mocked(FinanceSettingsRepository.saveProLabore).mockImplementation(
      async (data: any) => ({ ...data, updatedAt: 999 }),
    );
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(
      saveProLaboreSettingsHandler(makeReq(validData)),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("rejects a missing accountId", async () => {
    const { accountId, ...rest } = validData;
    await expect(
      saveProLaboreSettingsHandler(makeReq(rest)),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it.each([
    [0, "zero"],
    [-5, "negative"],
    [100.5, "above max"],
    [1000, "way above max"],
  ])("rejects percentage=%s (%s)", async (percentage) => {
    await expect(
      saveProLaboreSettingsHandler(makeReq({ ...validData, percentage })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it.each([
    [0, "zero"],
    [32, "above max"],
    [-1, "negative"],
    [1.5, "non-integer"],
  ])("rejects dueDay=%s (%s)", async (dueDay) => {
    await expect(
      saveProLaboreSettingsHandler(makeReq({ ...validData, dueDay })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it.each([1, 10, 50, 99.9, 100])(
    "accepts percentage=%s at the boundary",
    async (percentage) => {
      await saveProLaboreSettingsHandler(
        makeReq({ ...validData, percentage }),
      );
      expect(FinanceSettingsRepository.saveProLabore).toHaveBeenCalledWith(
        expect.objectContaining({ percentage }),
      );
    },
  );

  it.each([1, 15, 31])(
    "accepts dueDay=%s at the boundary",
    async (dueDay) => {
      await saveProLaboreSettingsHandler(makeReq({ ...validData, dueDay }));
      expect(FinanceSettingsRepository.saveProLabore).toHaveBeenCalledWith(
        expect.objectContaining({ dueDay }),
      );
    },
  );

  it("saves and returns the repository's post-save read", async () => {
    vi.mocked(FinanceSettingsRepository.saveProLabore).mockResolvedValueOnce({
      percentage: 10,
      accountId: "acc-1",
      dueDay: 5,
      updatedAt: 555,
    });
    const result = await saveProLaboreSettingsHandler(makeReq(validData));
    expect(result).toEqual({
      percentage: 10,
      accountId: "acc-1",
      dueDay: 5,
      updatedAt: 555,
    });
  });

  it("propagates a repository failure", async () => {
    vi.mocked(FinanceSettingsRepository.saveProLabore).mockRejectedValueOnce(
      new Error("firestore down"),
    );
    await expect(
      saveProLaboreSettingsHandler(makeReq(validData)),
    ).rejects.toThrow("firestore down");
  });
});
