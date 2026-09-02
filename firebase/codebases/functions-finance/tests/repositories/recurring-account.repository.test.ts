import { beforeEach, describe, expect, it, vi } from "vitest";

let autoIdCounter = 0;
function makeDocRef(id: string) {
  return {
    id,
    get: vi.fn(),
    set: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  };
}
const docRefs = new Map<string, ReturnType<typeof makeDocRef>>();
function getOrCreateDocRef(id?: string) {
  const key = id ?? `auto-${autoIdCounter++}`;
  if (!docRefs.has(key)) docRefs.set(key, makeDocRef(key));
  return docRefs.get(key)!;
}

const mockOrderByGet = vi.fn();
const mockCollection = {
  doc: vi.fn((id?: string) => getOrCreateDocRef(id)),
  orderBy: vi.fn(() => ({ get: mockOrderByGet })),
};
const mockDatabase = { collection: vi.fn(() => mockCollection) };

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { RecurringAccountRepository } = await import(
  "../../src/repositories/recurring-account.repository"
);

function makeSnap(exists: boolean, id: string, data?: Record<string, unknown>) {
  return { exists, id, data: () => data };
}

const baseInput = {
  type: "saida" as const,
  category: "despesa" as const,
  amount: 100,
  paymentMethod: "pix" as const,
  accountId: "acc-1",
  accountName: "Conta Principal",
  day: 10,
  startMonth: Date.UTC(2026, 0, 1),
  isRecurring: true,
  createdBy: "u1",
};

describe("RecurringAccountRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    docRefs.clear();
    autoIdCounter = 0;
  });

  describe("save", () => {
    it("creates a new doc with an auto-generated id when recurringAccountId is omitted", async () => {
      const ref = getOrCreateDocRef("auto-0");
      ref.get.mockResolvedValue(makeSnap(true, ref.id, { ...baseInput }));

      const result = await RecurringAccountRepository.save(baseInput);

      expect(result.recurringAccountId).toBe(ref.id);
      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({
          createdBy: "u1",
          createdAt: expect.anything(),
        }),
        { merge: true },
      );
    });

    it("deletes the endMonth field when it isn't provided", async () => {
      const ref = getOrCreateDocRef("auto-0");
      ref.get.mockResolvedValue(makeSnap(true, ref.id, { ...baseInput }));

      await RecurringAccountRepository.save(baseInput);

      const [payload] = ref.set.mock.calls[0];
      expect(payload).toHaveProperty("endMonth");
      expect(payload.endMonth).not.toBeUndefined();
    });

    it("stores the given endMonth when provided", async () => {
      const ref = getOrCreateDocRef("auto-0");
      const endMonth = Date.UTC(2026, 5, 1);
      ref.get.mockResolvedValue(
        makeSnap(true, ref.id, { ...baseInput, endMonth }),
      );

      await RecurringAccountRepository.save({ ...baseInput, endMonth });

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ endMonth }),
        { merge: true },
      );
    });

    it("updates an existing doc without touching createdBy/createdAt", async () => {
      const ref = getOrCreateDocRef("rec-1");
      ref.get.mockResolvedValue(
        makeSnap(true, "rec-1", { ...baseInput }),
      );

      await RecurringAccountRepository.save({
        ...baseInput,
        recurringAccountId: "rec-1",
      });

      const [payload] = ref.set.mock.calls[0];
      expect(payload).not.toHaveProperty("createdBy");
      expect(payload).not.toHaveProperty("createdAt");
    });

    it("throws not-found when updating a recurringAccountId that doesn't exist", async () => {
      const ref = getOrCreateDocRef("missing");
      ref.get.mockResolvedValue(makeSnap(false, "missing"));

      await expect(
        RecurringAccountRepository.save({
          ...baseInput,
          recurringAccountId: "missing",
        }),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.set).not.toHaveBeenCalled();
    });
  });

  describe("getById", () => {
    it("returns the mapped DTO when found", async () => {
      const ref = getOrCreateDocRef("rec-1");
      ref.get.mockResolvedValue(
        makeSnap(true, "rec-1", {
          ...baseInput,
          createdAt: { toMillis: () => 1000 },
          updatedAt: { toMillis: () => 2000 },
        }),
      );

      const result = await RecurringAccountRepository.getById("rec-1");
      expect(result).toMatchObject({
        recurringAccountId: "rec-1",
        createdAt: 1000,
        updatedAt: 2000,
      });
    });

    it("throws not-found when the doc doesn't exist", async () => {
      const ref = getOrCreateDocRef("missing");
      ref.get.mockResolvedValue(makeSnap(false, "missing"));

      await expect(
        RecurringAccountRepository.getById("missing"),
      ).rejects.toMatchObject({ code: "not-found" });
    });

    it("defaults createdAt/updatedAt to 0 when the timestamps are absent", async () => {
      const ref = getOrCreateDocRef("rec-2");
      ref.get.mockResolvedValue(makeSnap(true, "rec-2", { ...baseInput }));

      const result = await RecurringAccountRepository.getById("rec-2");
      expect(result.createdAt).toBe(0);
      expect(result.updatedAt).toBe(0);
    });
  });

  describe("listAll", () => {
    it("orders by startMonth descending", async () => {
      mockOrderByGet.mockResolvedValueOnce({ docs: [] });
      await RecurringAccountRepository.listAll();
      expect(mockCollection.orderBy).toHaveBeenCalledWith(
        "startMonth",
        "desc",
      );
    });

    it("maps every doc in the snapshot", async () => {
      mockOrderByGet.mockResolvedValueOnce({
        docs: [
          { id: "r1", data: () => ({ ...baseInput }) },
          { id: "r2", data: () => ({ ...baseInput, amount: 200 }) },
        ],
      });
      const result = await RecurringAccountRepository.listAll();
      expect(result).toHaveLength(2);
      expect(result[0].recurringAccountId).toBe("r1");
      expect(result[1].amount).toBe(200);
    });

    it("returns an empty array when there is nothing registered", async () => {
      mockOrderByGet.mockResolvedValueOnce({ docs: [] });
      const result = await RecurringAccountRepository.listAll();
      expect(result).toEqual([]);
    });
  });

  describe("delete", () => {
    it("returns the DTO before removing the doc", async () => {
      const ref = getOrCreateDocRef("rec-1");
      ref.get.mockResolvedValue(makeSnap(true, "rec-1", { ...baseInput }));

      const result = await RecurringAccountRepository.delete("rec-1");

      expect(result).toMatchObject({ recurringAccountId: "rec-1" });
      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found when the doc doesn't exist, without calling delete", async () => {
      const ref = getOrCreateDocRef("missing");
      ref.get.mockResolvedValue(makeSnap(false, "missing"));

      await expect(
        RecurringAccountRepository.delete("missing"),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });
});
