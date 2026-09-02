import { beforeEach, describe, expect, it, vi } from "vitest";

function makeDocRef() {
  return { get: vi.fn(), set: vi.fn().mockResolvedValue(undefined) };
}

const docRefs: Record<string, ReturnType<typeof makeDocRef>> = {
  general: makeDocRef(),
  proLabore: makeDocRef(),
};

const mockCollection = { doc: vi.fn((id: string) => docRefs[id]) };
const mockDatabase = { collection: vi.fn(() => mockCollection) };

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { FinanceSettingsRepository } = await import(
  "../../src/repositories/finance-settings.repository"
);

function makeSnap(exists: boolean, data?: Record<string, unknown>) {
  return { exists, data: () => data };
}

describe("FinanceSettingsRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getGeneral", () => {
    it("returns an empty object when the doc doesn't exist", async () => {
      docRefs.general.get.mockResolvedValueOnce(makeSnap(false));
      const result = await FinanceSettingsRepository.getGeneral();
      expect(result).toEqual({});
    });

    it("maps stored fields, converting the Firestore Timestamp to millis", async () => {
      docRefs.general.get.mockResolvedValueOnce(
        makeSnap(true, {
          defaultReceivableAccountId: "acc-1",
          defaultAsaasAccountId: "asaas-1",
          updatedAt: { toMillis: () => 1700000000000 },
        }),
      );
      const result = await FinanceSettingsRepository.getGeneral();
      expect(result).toEqual({
        defaultReceivableAccountId: "acc-1",
        defaultAsaasAccountId: "asaas-1",
        updatedAt: 1700000000000,
      });
    });

    it("leaves updatedAt undefined when the doc has no timestamp", async () => {
      docRefs.general.get.mockResolvedValueOnce(
        makeSnap(true, { defaultReceivableAccountId: "acc-1" }),
      );
      const result = await FinanceSettingsRepository.getGeneral();
      expect(result.updatedAt).toBeUndefined();
    });
  });

  describe("saveGeneral", () => {
    it("merges the given fields into the 'general' doc", async () => {
      docRefs.general.get.mockResolvedValue(
        makeSnap(true, { defaultReceivableAccountId: "acc-1" }),
      );
      await FinanceSettingsRepository.saveGeneral({
        defaultReceivableAccountId: "acc-1",
      });
      expect(docRefs.general.set).toHaveBeenCalledWith(
        expect.objectContaining({ defaultReceivableAccountId: "acc-1" }),
        { merge: true },
      );
    });

    it("saves an empty payload, clearing nothing but touching updatedAt", async () => {
      docRefs.general.get.mockResolvedValue(makeSnap(true, {}));
      await FinanceSettingsRepository.saveGeneral({});
      expect(docRefs.general.set).toHaveBeenCalledWith(
        expect.objectContaining({ updatedAt: expect.anything() }),
        { merge: true },
      );
    });

    it("returns a fresh read after saving", async () => {
      docRefs.general.get.mockResolvedValue(
        makeSnap(true, { defaultAsaasAccountId: "asaas-2" }),
      );
      const result = await FinanceSettingsRepository.saveGeneral({
        defaultAsaasAccountId: "asaas-2",
      });
      expect(result).toMatchObject({ defaultAsaasAccountId: "asaas-2" });
    });
  });

  describe("getProLabore", () => {
    it("returns an empty object when the doc doesn't exist", async () => {
      docRefs.proLabore.get.mockResolvedValueOnce(makeSnap(false));
      const result = await FinanceSettingsRepository.getProLabore();
      expect(result).toEqual({});
    });

    it("maps stored fields, converting the Firestore Timestamp to millis", async () => {
      docRefs.proLabore.get.mockResolvedValueOnce(
        makeSnap(true, {
          percentage: 12.5,
          accountId: "acc-9",
          dueDay: 5,
          updatedAt: { toMillis: () => 1690000000000 },
        }),
      );
      const result = await FinanceSettingsRepository.getProLabore();
      expect(result).toEqual({
        percentage: 12.5,
        accountId: "acc-9",
        dueDay: 5,
        updatedAt: 1690000000000,
      });
    });
  });

  describe("saveProLabore", () => {
    it("merges the given fields into the 'proLabore' doc", async () => {
      docRefs.proLabore.get.mockResolvedValue(
        makeSnap(true, { percentage: 10, accountId: "acc-1", dueDay: 5 }),
      );
      await FinanceSettingsRepository.saveProLabore({
        percentage: 10,
        accountId: "acc-1",
        dueDay: 5,
      });
      expect(docRefs.proLabore.set).toHaveBeenCalledWith(
        expect.objectContaining({ percentage: 10, dueDay: 5 }),
        { merge: true },
      );
    });

    it("returns a fresh read after saving", async () => {
      docRefs.proLabore.get.mockResolvedValue(
        makeSnap(true, { percentage: 20, accountId: "acc-2", dueDay: 10 }),
      );
      const result = await FinanceSettingsRepository.saveProLabore({
        percentage: 20,
        accountId: "acc-2",
        dueDay: 10,
      });
      expect(result).toMatchObject({ percentage: 20, accountId: "acc-2" });
    });

    it("writing 'general' and 'proLabore' touch independent docs", async () => {
      docRefs.general.get.mockResolvedValue(makeSnap(true, {}));
      docRefs.proLabore.get.mockResolvedValue(makeSnap(true, {}));
      await FinanceSettingsRepository.saveGeneral({});
      await FinanceSettingsRepository.saveProLabore({
        percentage: 5,
        accountId: "acc-1",
        dueDay: 1,
      });
      expect(docRefs.general.set).toHaveBeenCalledTimes(1);
      expect(docRefs.proLabore.set).toHaveBeenCalledTimes(1);
    });
  });
});
