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

const tagsCol = makeSubCollection();
const leadsCol = makeSubCollection();

const companyDoc = {
  collection: vi.fn((name: string) => {
    if (name === "crm_tags") return tagsCol;
    if (name === "leads") return leadsCol;
    throw new Error(`unexpected subcollection: ${name}`);
  }),
};

const mockDatabase = {
  collection: vi.fn(() => ({ doc: vi.fn(() => companyDoc) })),
};

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { TagRepository } = await import("../../src/repositories/tag.repository");

const COMPANY_ID = "company-1";

describe("TagRepository", () => {
  beforeEach(() => {
    tagsCol.reset();
    leadsCol.reset();
    vi.clearAllMocks();
    tagsCol.queryGet.mockResolvedValue({ empty: true, docs: [] });
    leadsCol.queryGet.mockResolvedValue({ empty: true, docs: [] });
  });

  describe("listAll", () => {
    it("sorts tags by name", async () => {
      tagsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [
          { id: "t2", data: () => ({ name: "Urgente" }) },
          { id: "t1", data: () => ({ name: "Frio" }) },
        ],
      });
      const result = await TagRepository.listAll(COMPANY_ID);
      expect(result.map((t) => t.name)).toEqual(["Frio", "Urgente"]);
    });

    it("returns an empty array when the company has no tags", async () => {
      tagsCol.get.mockResolvedValueOnce({ empty: true, docs: [] });
      expect(await TagRepository.listAll(COMPANY_ID)).toEqual([]);
    });

    it("reads the tags subcollection of the given company", async () => {
      tagsCol.get.mockResolvedValueOnce({ empty: true, docs: [] });
      await TagRepository.listAll(COMPANY_ID);
      expect(companyDoc.collection).toHaveBeenCalledWith("crm_tags");
    });
  });

  describe("save", () => {
    it("creates a tag scoped to the company", async () => {
      const result = await TagRepository.save(COMPANY_ID, { name: "Quente" } as any);

      expect(tagsCol.refFor("auto-0").set).toHaveBeenCalledWith(
        expect.objectContaining({ companyId: COMPANY_ID, name: "Quente" }),
      );
      expect(result).toEqual({ tagId: "auto-0", name: "Quente" });
    });

    it("stamps createdAt on the new tag", async () => {
      await TagRepository.save(COMPANY_ID, { name: "Quente" } as any);
      const [payload] = tagsCol.refFor("auto-0").set.mock.calls[0] as any;
      expect(payload).toHaveProperty("createdAt");
    });
  });

  describe("delete", () => {
    it("removes a tag that no lead references", async () => {
      const ref = tagsCol.refFor("tag-1");
      ref.get.mockResolvedValueOnce({ exists: true, data: () => ({ name: "X" }) });
      leadsCol.queryGet.mockResolvedValueOnce({ empty: true, docs: [] });

      await TagRepository.delete(COMPANY_ID, "tag-1");

      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found when the tag doesn't exist", async () => {
      const ref = tagsCol.refFor("missing");
      ref.get.mockResolvedValueOnce({ exists: false });

      await expect(
        TagRepository.delete(COMPANY_ID, "missing"),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.delete).not.toHaveBeenCalled();
    });

    it("blocks deletion with failed-precondition when a lead still uses the tag", async () => {
      const ref = tagsCol.refFor("tag-1");
      ref.get.mockResolvedValueOnce({ exists: true, data: () => ({ name: "X" }) });
      leadsCol.queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [{ id: "lead-1", data: () => ({}) }],
      });

      await expect(
        TagRepository.delete(COMPANY_ID, "tag-1"),
      ).rejects.toMatchObject({ code: "failed-precondition" });
      expect(ref.delete).not.toHaveBeenCalled();
    });

    it("checks lead usage with an array-contains query on tagIds", async () => {
      const ref = tagsCol.refFor("tag-1");
      ref.get.mockResolvedValueOnce({ exists: true, data: () => ({ name: "X" }) });
      leadsCol.queryGet.mockResolvedValueOnce({ empty: true, docs: [] });

      await TagRepository.delete(COMPANY_ID, "tag-1");

      expect(leadsCol.where).toHaveBeenCalledWith(
        "tagIds",
        "array-contains",
        "tag-1",
      );
    });
  });
});
