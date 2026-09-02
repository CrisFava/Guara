import { beforeEach, describe, expect, it, vi } from "vitest";

function makeDocRef(id: string) {
  return {
    id,
    get: vi.fn(),
    set: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  };
}

let autoId = 0;
const guideRefs = new Map<string, ReturnType<typeof makeDocRef>>();
const queryGet = vi.fn(async () => ({ empty: true, docs: [] as any[] }));
const query: any = {
  where: vi.fn(() => query),
  orderBy: vi.fn(() => query),
  limit: vi.fn(() => query),
  startAfter: vi.fn(() => query),
  get: queryGet,
};
const guidesCol: any = {
  doc: vi.fn((id?: string) => {
    const key = id ?? `auto-${autoId++}`;
    if (!guideRefs.has(key)) guideRefs.set(key, makeDocRef(key));
    return guideRefs.get(key)!;
  }),
  where: vi.fn(() => query),
  orderBy: vi.fn(() => query),
  limit: vi.fn(() => query),
  startAfter: vi.fn(() => query),
  get: queryGet,
};
function guideRef(id: string) {
  if (!guideRefs.has(id)) guideRefs.set(id, makeDocRef(id));
  return guideRefs.get(id)!;
}

const hubRef = {
  id: "hub",
  get: vi.fn(),
  collection: vi.fn(() => guidesCol),
};

const txGet = vi.fn();
const txSet = vi.fn();
const mockDatabase = {
  collection: vi.fn(() => ({ doc: vi.fn(() => hubRef) })),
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

const { GuideRepository } = await import(
  "../../src/repositories/guide.repository"
);

function storedGuide(overrides: Record<string, unknown> = {}) {
  return {
    sequence: 1,
    name: "G-001-Anúncios",
    driveUrl: "https://drive",
    ...overrides,
  };
}

function snap(exists: boolean, id: string, data?: Record<string, unknown>) {
  return { exists, id, data: () => data };
}

function queryDoc(id: string, data: Record<string, unknown>) {
  return { id, data: () => data, get: (field: string) => (data as any)[field] };
}

describe("GuideRepository", () => {
  beforeEach(() => {
    guideRefs.clear();
    autoId = 0;
    vi.clearAllMocks();
    queryGet.mockResolvedValue({ empty: true, docs: [] });
    txGet.mockResolvedValue({ data: () => ({}) });
    hubRef.get.mockResolvedValue({ data: () => ({}) });
  });

  describe("peekNextSequence", () => {
    it("returns 1 when no guide was ever created", async () => {
      hubRef.get.mockResolvedValueOnce({ data: () => ({}) });
      expect(await GuideRepository.peekNextSequence()).toBe(1);
    });

    it("returns the stored sequence plus one", async () => {
      hubRef.get.mockResolvedValueOnce({ data: () => ({ guideSequence: 7 }) });
      expect(await GuideRepository.peekNextSequence()).toBe(8);
    });

    it("doesn't allocate the number it previews", async () => {
      hubRef.get.mockResolvedValueOnce({ data: () => ({ guideSequence: 7 }) });
      await GuideRepository.peekNextSequence();
      expect(mockDatabase.runTransaction).not.toHaveBeenCalled();
    });
  });

  describe("listAll", () => {
    it("sorts guides by sequence", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          queryDoc("g2", storedGuide({ sequence: 2, name: "G-002" })),
          queryDoc("g1", storedGuide({ sequence: 1, name: "G-001" })),
        ],
      });
      const result = await GuideRepository.listAll();
      expect(result.map((g) => g.sequence)).toEqual([1, 2]);
    });

    it("defaults array and text fields that were never stored", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [queryDoc("g1", storedGuide())],
      });
      const result = await GuideRepository.listAll();
      expect(result[0]).toMatchObject({
        intentTags: [],
        platformTags: [],
        scriptPrompt: "",
        scriptGuide: [],
        assignedCompanyIds: [],
        createdAt: 0,
        updatedAt: 0,
      });
    });
  });

  describe("listPage", () => {
    it("filters by lowercased search token", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      await GuideRepository.listPage({
        limit: 10,
        filters: { search: "  ANÚNCIOS " },
      } as any);
      expect(guidesCol.where).toHaveBeenCalledWith(
        "searchTokens",
        "array-contains",
        "anúncios",
      );
    });

    it("ignores a blank search string", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      await GuideRepository.listPage({
        limit: 10,
        filters: { search: "   " },
      } as any);
      expect(guidesCol.where).not.toHaveBeenCalled();
    });

    it("returns a nextCursor when there are more rows than the limit", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          queryDoc("g1", storedGuide()),
          queryDoc("g2", storedGuide()),
          queryDoc("g3", storedGuide()),
        ],
      });
      const page = await GuideRepository.listPage({ limit: 2 } as any);
      expect(page.items).toHaveLength(2);
      expect(page.nextCursor).toBeTruthy();
    });
  });

  describe("getById", () => {
    it("maps the stored guide", async () => {
      guideRef("g1").get.mockResolvedValueOnce(
        snap(true, "g1", storedGuide({ intentTags: ["awareness"] })),
      );
      const result = await GuideRepository.getById("g1");
      expect(result).toMatchObject({ guideId: "g1", intentTags: ["awareness"] });
    });

    it("throws not-found when the guide doesn't exist", async () => {
      guideRef("missing").get.mockResolvedValueOnce(snap(false, "missing"));
      await expect(GuideRepository.getById("missing")).rejects.toMatchObject({
        code: "not-found",
      });
    });
  });

  describe("save", () => {
    it("allocates the next sequence and builds a G-prefixed name on create", async () => {
      txGet.mockResolvedValueOnce({ data: () => ({ guideSequence: 2 }) });
      const ref = guideRef("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedGuide({ sequence: 3 })));

      await GuideRepository.save("u1", { name: "Anúncios" } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ sequence: 3, name: "G-003-Anúncios" }),
        { merge: true },
      );
    });

    it("uses the bare code as the name when no label is given", async () => {
      txGet.mockResolvedValueOnce({ data: () => ({}) });
      const ref = guideRef("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedGuide()));

      await GuideRepository.save("u1", {} as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ name: "G-001" }),
        { merge: true },
      );
    });

    it("trims the label before composing the name", async () => {
      txGet.mockResolvedValueOnce({ data: () => ({}) });
      const ref = guideRef("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedGuide()));

      await GuideRepository.save("u1", { name: "  Anúncios  " } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ name: "G-001-Anúncios" }),
        { merge: true },
      );
    });

    it("stamps createdBy and createdAt only on create", async () => {
      txGet.mockResolvedValueOnce({ data: () => ({}) });
      const ref = guideRef("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedGuide()));

      await GuideRepository.save("u1", { name: "Anúncios" } as any);

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload.createdBy).toBe("u1");
      expect(payload).toHaveProperty("createdAt");
    });

    it("keeps the existing sequence when updating, without allocating a new one", async () => {
      const ref = guideRef("g1");
      ref.get.mockResolvedValue(snap(true, "g1", storedGuide({ sequence: 5 })));

      await GuideRepository.save("u1", {
        guideId: "g1",
        name: "Novo título",
      } as any);

      expect(mockDatabase.runTransaction).not.toHaveBeenCalled();
      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ sequence: 5, name: "G-005-Novo título" }),
        { merge: true },
      );
    });

    it("throws not-found when updating a guide that doesn't exist", async () => {
      const ref = guideRef("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        GuideRepository.save("u1", { guideId: "missing" } as any),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.set).not.toHaveBeenCalled();
    });

    it("builds searchTokens from the name and both tag lists", async () => {
      txGet.mockResolvedValueOnce({ data: () => ({}) });
      const ref = guideRef("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedGuide()));

      await GuideRepository.save("u1", {
        name: "Anúncios",
        intentTags: ["awareness"],
        platformTags: ["meta"],
      } as any);

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload.searchTokens).toEqual(expect.arrayContaining(["meta"]));
    });
  });

  describe("nextSequence allocation", () => {
    it("persists the incremented sequence on the hub doc", async () => {
      txGet.mockResolvedValueOnce({ data: () => ({ guideSequence: 4 }) });
      const ref = guideRef("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedGuide()));

      await GuideRepository.save("u1", { name: "X" } as any);

      expect(txSet).toHaveBeenCalledWith(
        hubRef,
        { guideSequence: 5 },
        { merge: true },
      );
    });
  });

  describe("delete", () => {
    it("removes an existing guide", async () => {
      const ref = guideRef("g1");
      ref.get.mockResolvedValueOnce(snap(true, "g1", storedGuide()));

      await GuideRepository.delete("g1");

      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found without deleting when the guide is missing", async () => {
      const ref = guideRef("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(GuideRepository.delete("missing")).rejects.toMatchObject({
        code: "not-found",
      });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });

  describe("listByCompany", () => {
    it("filters by assignedCompanyIds and sorts by name", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          queryDoc("g2", storedGuide({ name: "Zeta" })),
          queryDoc("g1", storedGuide({ name: "Alpha" })),
        ],
      });

      const result = await GuideRepository.listByCompany("company-1");

      expect(guidesCol.where).toHaveBeenCalledWith(
        "assignedCompanyIds",
        "array-contains",
        "company-1",
      );
      expect(result.map((g) => g.name)).toEqual(["Alpha", "Zeta"]);
    });

    it("returns the content DTO without internal fields", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [queryDoc("g1", storedGuide({ sequence: 3 }))],
      });

      const result = await GuideRepository.listByCompany("company-1");

      expect(result[0]).not.toHaveProperty("sequence");
      expect(result[0]).not.toHaveProperty("assignedCompanyIds");
    });
  });

  describe("getForCompany", () => {
    it("returns the guide when it is assigned to the company", async () => {
      guideRef("g1").get.mockResolvedValueOnce(
        snap(true, "g1", storedGuide({ assignedCompanyIds: ["company-1"] })),
      );

      const result = await GuideRepository.getForCompany("company-1", "g1");

      expect(result.guideId).toBe("g1");
    });

    it("throws permission-denied when the guide isn't assigned to the company", async () => {
      guideRef("g1").get.mockResolvedValueOnce(
        snap(true, "g1", storedGuide({ assignedCompanyIds: ["other"] })),
      );

      await expect(
        GuideRepository.getForCompany("company-1", "g1"),
      ).rejects.toMatchObject({ code: "permission-denied" });
    });

    it("throws permission-denied when the guide has no assignments at all", async () => {
      guideRef("g1").get.mockResolvedValueOnce(snap(true, "g1", storedGuide()));

      await expect(
        GuideRepository.getForCompany("company-1", "g1"),
      ).rejects.toMatchObject({ code: "permission-denied" });
    });

    it("throws not-found when the guide doesn't exist", async () => {
      guideRef("missing").get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        GuideRepository.getForCompany("company-1", "missing"),
      ).rejects.toMatchObject({ code: "not-found" });
    });
  });

  describe("getPublic", () => {
    it("returns the content DTO regardless of assignment", async () => {
      guideRef("g1").get.mockResolvedValueOnce(
        snap(true, "g1", storedGuide({ assignedCompanyIds: ["other"] })),
      );

      const result = await GuideRepository.getPublic("g1");

      expect(result.guideId).toBe("g1");
      expect(result).not.toHaveProperty("assignedCompanyIds");
    });

    it("throws not-found when the guide doesn't exist", async () => {
      guideRef("missing").get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(GuideRepository.getPublic("missing")).rejects.toMatchObject({
        code: "not-found",
      });
    });
  });
});
