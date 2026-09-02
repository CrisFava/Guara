import { beforeEach, describe, expect, it, vi } from "vitest";

function makeDocRef(id: string) {
  return {
    id,
    get: vi.fn(),
    set: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  };
}

function makeSubCollection() {
  let autoId = 0;
  const refs = new Map<string, ReturnType<typeof makeDocRef>>();
  const queryGet = vi.fn(async () => ({ empty: true, docs: [] as any[] }));
  const query: any = {
    where: vi.fn(() => query),
    limit: vi.fn(() => query),
    get: queryGet,
  };
  return {
    doc: vi.fn((id?: string) => {
      const key = id ?? `auto-${autoId++}`;
      if (!refs.has(key)) refs.set(key, makeDocRef(key));
      return refs.get(key)!;
    }),
    get: vi.fn(async () => ({ empty: true, docs: [] as any[] })),
    where: vi.fn(() => query),
    limit: vi.fn(() => query),
    queryGet,
    refFor(id: string) {
      if (!refs.has(id)) refs.set(id, makeDocRef(id));
      return refs.get(id)!;
    },
    reset() {
      refs.clear();
      autoId = 0;
      queryGet.mockResolvedValue({ empty: true, docs: [] });
    },
  };
}

const originsCol = makeSubCollection();
const leadsCol = makeSubCollection();

const companyDoc = {
  collection: vi.fn((name: string) => {
    if (name === "crm_origins") return originsCol;
    if (name === "leads") return leadsCol;
    throw new Error(`unexpected subcollection: ${name}`);
  }),
};

const transactionGet = vi.fn();
const transactionSet = vi.fn();
const mockDatabase = {
  collection: vi.fn(() => ({ doc: vi.fn(() => companyDoc) })),
  runTransaction: vi.fn(async (cb: (t: any) => unknown) =>
    cb({ get: transactionGet, set: transactionSet }),
  ),
};

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { OriginRepository } = await import(
  "../../src/repositories/origin.repository"
);
const { DEFAULT_ORIGIN_NAMES } = await import("../../src/types/origin.document");

const COMPANY_ID = "company-1";

describe("OriginRepository", () => {
  beforeEach(() => {
    originsCol.reset();
    leadsCol.reset();
    vi.clearAllMocks();
    originsCol.queryGet.mockResolvedValue({ empty: true, docs: [] });
    leadsCol.queryGet.mockResolvedValue({ empty: true, docs: [] });
  });

  describe("listAll", () => {
    it("seeds the default origins when the company has none", async () => {
      transactionGet.mockResolvedValueOnce({ empty: true, docs: [] });

      const result = await OriginRepository.listAll(COMPANY_ID);

      expect(transactionSet).toHaveBeenCalledTimes(DEFAULT_ORIGIN_NAMES.length);
      expect(result.map((o) => o.name)).toEqual([...DEFAULT_ORIGIN_NAMES]);
    });

    it("stamps companyId and createdAt on every seeded origin", async () => {
      transactionGet.mockResolvedValueOnce({ empty: true, docs: [] });

      await OriginRepository.listAll(COMPANY_ID);

      expect(transactionSet).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          companyId: COMPANY_ID,
          createdAt: expect.anything(),
        }),
      );
    });

    it("returns existing origins sorted by name, seeding nothing", async () => {
      transactionGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          { id: "o2", data: () => ({ name: "Site" }) },
          { id: "o1", data: () => ({ name: "Indicação" }) },
        ],
      });

      const result = await OriginRepository.listAll(COMPANY_ID);

      expect(result.map((o) => o.name)).toEqual(["Indicação", "Site"]);
      expect(transactionSet).not.toHaveBeenCalled();
    });

    it("runs the seed check inside a transaction", async () => {
      transactionGet.mockResolvedValueOnce({ empty: false, docs: [] });
      await OriginRepository.listAll(COMPANY_ID);
      expect(mockDatabase.runTransaction).toHaveBeenCalledTimes(1);
    });
  });

  describe("save", () => {
    it("creates an origin scoped to the company", async () => {
      const result = await OriginRepository.save(COMPANY_ID, {
        name: "Meta Ads",
      } as any);

      expect(originsCol.refFor("auto-0").set).toHaveBeenCalledWith(
        expect.objectContaining({ companyId: COMPANY_ID, name: "Meta Ads" }),
      );
      expect(result).toEqual({ originId: "auto-0", name: "Meta Ads" });
    });
  });

  describe("delete", () => {
    it("removes an origin that no lead references", async () => {
      const ref = originsCol.refFor("origin-1");
      ref.get.mockResolvedValueOnce({ exists: true, data: () => ({ name: "X" }) });
      leadsCol.queryGet.mockResolvedValueOnce({ empty: true, docs: [] });

      await OriginRepository.delete(COMPANY_ID, "origin-1");

      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found when the origin doesn't exist", async () => {
      const ref = originsCol.refFor("missing");
      ref.get.mockResolvedValueOnce({ exists: false });

      await expect(
        OriginRepository.delete(COMPANY_ID, "missing"),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.delete).not.toHaveBeenCalled();
    });

    it("blocks deletion with failed-precondition when a lead still uses the origin", async () => {
      const ref = originsCol.refFor("origin-1");
      ref.get.mockResolvedValueOnce({ exists: true, data: () => ({ name: "X" }) });
      leadsCol.queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [{ id: "lead-1", data: () => ({}) }],
      });

      await expect(
        OriginRepository.delete(COMPANY_ID, "origin-1"),
      ).rejects.toMatchObject({ code: "failed-precondition" });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });
});
