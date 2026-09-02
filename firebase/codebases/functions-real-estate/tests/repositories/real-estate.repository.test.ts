import { beforeEach, describe, expect, it, vi } from "vitest";
import { Timestamp } from "firebase-admin/firestore";

function makeDocRef(id: string) {
  return {
    id,
    get: vi.fn(),
    set: vi.fn().mockResolvedValue(undefined),
    update: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  };
}

let autoId = 0;
const refs = new Map<string, ReturnType<typeof makeDocRef>>();
function refFor(id: string) {
  if (!refs.has(id)) refs.set(id, makeDocRef(id));
  return refs.get(id)!;
}

const queryGet = vi.fn(async () => ({ empty: true, docs: [] as any[] }));
const query: any = {
  where: vi.fn(() => query),
  orderBy: vi.fn(() => query),
  limit: vi.fn(() => query),
  startAfter: vi.fn(() => query),
  get: queryGet,
};
const realEstatesCol: any = {
  doc: vi.fn((id?: string) => refFor(id ?? `auto-${autoId++}`)),
  where: vi.fn(() => query),
  orderBy: vi.fn(() => query),
  limit: vi.fn(() => query),
  startAfter: vi.fn(() => query),
  get: queryGet,
};
const countersCol: any = { doc: vi.fn(() => refFor("counter")) };

const companyDoc = {
  collection: vi.fn((name: string) => {
    if (name === "real_estates") return realEstatesCol;
    if (name === "counters") return countersCol;
    throw new Error(`unexpected subcollection: ${name}`);
  }),
};

const txGet = vi.fn();
const txSet = vi.fn();
const mockDatabase = {
  collection: vi.fn(() => ({ doc: vi.fn(() => companyDoc) })),
  runTransaction: vi.fn(async (cb: (t: any) => unknown) =>
    cb({ get: txGet, set: txSet }),
  ),
};

vi.mock("functions-shared", async () => {
  const pagination = await import(
    "../../../functions-shared/src/utils/pagination.util"
  );
  const search = await import("../../../functions-shared/src/utils/search.util");
  return { database: mockDatabase, ...pagination, ...search };
});

const { RealEstateRepository } = await import(
  "../../src/repositories/real-estate.repository"
);

const COMPANY_ID = "company-1";

function storedProperty(overrides: Record<string, unknown> = {}) {
  return {
    companyId: COMPANY_ID,
    code: "I-001",
    title: "Apartamento centro",
    ...overrides,
  };
}

function snap(exists: boolean, id: string, data?: Record<string, unknown>) {
  return { exists, id, data: () => data };
}

function queryDoc(id: string, data: Record<string, unknown>) {
  return { id, data: () => data, get: (field: string) => (data as any)[field] };
}

describe("RealEstateRepository", () => {
  beforeEach(() => {
    refs.clear();
    autoId = 0;
    vi.clearAllMocks();
    queryGet.mockResolvedValue({ empty: true, docs: [] });
    txGet.mockResolvedValue(snap(false, "auto-0"));
  });

  describe("save", () => {
    it("allocates the first sequential code on create", async () => {
      txGet
        .mockResolvedValueOnce(snap(false, "auto-0"))
        .mockResolvedValueOnce({ data: () => ({}) });
      refFor("auto-0").get.mockResolvedValue(
        snap(true, "auto-0", storedProperty()),
      );

      await RealEstateRepository.save(COMPANY_ID, "u1", {} as any);

      expect(txSet).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ code: "I-001" }),
        { merge: true },
      );
    });

    it("continues the sequence from the stored counter", async () => {
      txGet
        .mockResolvedValueOnce(snap(false, "auto-0"))
        .mockResolvedValueOnce({ data: () => ({ value: 41 }) });
      refFor("auto-0").get.mockResolvedValue(
        snap(true, "auto-0", storedProperty({ code: "I-042" })),
      );

      await RealEstateRepository.save(COMPANY_ID, "u1", {} as any);

      expect(txSet).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ code: "I-042" }),
        { merge: true },
      );
      expect(txSet).toHaveBeenCalledWith(
        refFor("counter"),
        { value: 42 },
        { merge: true },
      );
    });

    it("applies the default status and boolean/array defaults on create", async () => {
      txGet
        .mockResolvedValueOnce(snap(false, "auto-0"))
        .mockResolvedValueOnce({ data: () => ({}) });
      refFor("auto-0").get.mockResolvedValue(
        snap(true, "auto-0", storedProperty()),
      );

      await RealEstateRepository.save(COMPANY_ID, "u1", {} as any);

      expect(txSet).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          status: "disponivel",
          furnishings: "nao",
          acceptsFinancing: false,
          negotiable: false,
          features: [],
          photos: [],
          visibleOnWebsite: false,
        }),
        { merge: true },
      );
    });

    it("treats a client-generated id whose doc doesn't exist yet as a create", async () => {
      txGet
        .mockResolvedValueOnce(snap(false, "pre-generated"))
        .mockResolvedValueOnce({ data: () => ({}) });
      refFor("pre-generated").get.mockResolvedValue(
        snap(true, "pre-generated", storedProperty()),
      );

      await RealEstateRepository.save(COMPANY_ID, "u1", {
        realEstateId: "pre-generated",
      } as any);

      expect(txSet).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ createdBy: "u1", code: "I-001" }),
        { merge: true },
      );
    });

    it("doesn't allocate a new code when the document already exists", async () => {
      txGet.mockResolvedValueOnce(snap(true, "re-1", storedProperty()));
      refFor("re-1").get.mockResolvedValue(snap(true, "re-1", storedProperty()));

      await RealEstateRepository.save(COMPANY_ID, "u1", {
        realEstateId: "re-1",
        title: "Novo título",
      } as any);

      const payloads = txSet.mock.calls.map((c) => c[1]);
      expect(payloads.every((p: any) => !("code" in p))).toBe(true);
      expect(payloads.every((p: any) => !("createdBy" in p))).toBe(true);
    });

    it("honors an explicit status given on create", async () => {
      txGet
        .mockResolvedValueOnce(snap(false, "auto-0"))
        .mockResolvedValueOnce({ data: () => ({}) });
      refFor("auto-0").get.mockResolvedValue(
        snap(true, "auto-0", storedProperty({ status: "vendido" })),
      );

      await RealEstateRepository.save(COMPANY_ID, "u1", {
        status: "vendido",
      } as any);

      expect(txSet).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ status: "vendido" }),
        { merge: true },
      );
    });
  });

  describe("listByCompany", () => {
    it("maps every property, applying DTO defaults", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [queryDoc("re-1", storedProperty())],
      });

      const result = await RealEstateRepository.listByCompany(COMPANY_ID);

      expect(result[0]).toMatchObject({
        realEstateId: "re-1",
        status: "disponivel",
        purposes: [],
        features: [],
        furnishings: "nao",
        acceptsFinancing: false,
        createdAt: 0,
      });
    });

    it("returns an empty array when the company has no properties", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      expect(await RealEstateRepository.listByCompany(COMPANY_ID)).toEqual([]);
    });
  });

  describe("listPage", () => {
    it("filters by lowercased search token", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      await RealEstateRepository.listPage(COMPANY_ID, {
        limit: 10,
        filters: { search: " I-001 " },
      } as any);
      expect(realEstatesCol.where).toHaveBeenCalledWith(
        "searchTokens",
        "array-contains",
        "i-001",
      );
    });

    it("ignores a blank search string", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      await RealEstateRepository.listPage(COMPANY_ID, {
        limit: 10,
        filters: { search: "  " },
      } as any);
      expect(realEstatesCol.where).not.toHaveBeenCalled();
    });

    it("returns a nextCursor when there are more rows than the limit", async () => {
      const createdAt = Timestamp.fromMillis(Date.UTC(2026, 0, 1));
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          queryDoc("re-1", storedProperty({ createdAt })),
          queryDoc("re-2", storedProperty({ createdAt })),
          queryDoc("re-3", storedProperty({ createdAt })),
        ],
      });

      const page = await RealEstateRepository.listPage(COMPANY_ID, {
        limit: 2,
      } as any);

      expect(page.items).toHaveLength(2);
      expect(page.nextCursor).toBeTruthy();
    });
  });

  describe("findByCode", () => {
    it("returns undefined when no property matches the code", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      expect(
        await RealEstateRepository.findByCode(COMPANY_ID, "I-999"),
      ).toBeUndefined();
    });

    it("returns the matching property", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [queryDoc("re-1", storedProperty())],
      });
      const result = await RealEstateRepository.findByCode(COMPANY_ID, "I-001");
      expect(result).toMatchObject({ realEstateId: "re-1", code: "I-001" });
    });
  });

  describe("updateStatus", () => {
    it("updates the status of an existing property", async () => {
      const ref = refFor("re-1");
      ref.get.mockResolvedValueOnce(snap(true, "re-1", storedProperty()));

      await RealEstateRepository.updateStatus(COMPANY_ID, "re-1", "vendido");

      expect(ref.update).toHaveBeenCalledWith(
        expect.objectContaining({ status: "vendido" }),
      );
    });

    it("throws not-found when the property doesn't exist", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        RealEstateRepository.updateStatus(COMPANY_ID, "missing", "vendido"),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.update).not.toHaveBeenCalled();
    });
  });

  describe("delete", () => {
    it("removes an existing property", async () => {
      const ref = refFor("re-1");
      ref.get.mockResolvedValueOnce(snap(true, "re-1", storedProperty()));

      await RealEstateRepository.delete(COMPANY_ID, "re-1");

      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found without deleting when the property is missing", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        RealEstateRepository.delete(COMPANY_ID, "missing"),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });
});
