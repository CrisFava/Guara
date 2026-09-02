import { beforeEach, describe, expect, it, vi } from "vitest";

function makeDocRef(id: string) {
  return {
    id,
    get: vi.fn(),
    set: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  };
}

function makeCollection() {
  let autoId = 0;
  const refs = new Map<string, ReturnType<typeof makeDocRef>>();
  const queryGet = vi.fn(async () => ({ empty: true, docs: [] as any[] }));
  const query: any = {
    where: vi.fn(() => query),
    orderBy: vi.fn(() => query),
    limit: vi.fn(() => query),
    get: queryGet,
  };
  return {
    doc: vi.fn((id?: string) => {
      const key = id ?? `auto-${autoId++}`;
      if (!refs.has(key)) refs.set(key, makeDocRef(key));
      return refs.get(key)!;
    }),
    where: vi.fn(() => query),
    orderBy: vi.fn(() => query),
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

const subcategoriesCol = makeCollection();
const transactionsCol = makeCollection();

const mockDatabase = {
  collection: vi.fn((name: string) => {
    if (name === "finance_subcategories") return subcategoriesCol;
    if (name === "finance_transactions") return transactionsCol;
    throw new Error(`unexpected collection: ${name}`);
  }),
};

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { SubcategoryRepository } = await import(
  "../../src/repositories/subcategory.repository"
);

function snap(exists: boolean, id: string, data?: Record<string, unknown>) {
  return { exists, id, data: () => data };
}

describe("SubcategoryRepository", () => {
  beforeEach(() => {
    subcategoriesCol.reset();
    transactionsCol.reset();
    vi.clearAllMocks();
    subcategoriesCol.queryGet.mockResolvedValue({ empty: true, docs: [] });
    transactionsCol.queryGet.mockResolvedValue({ empty: true, docs: [] });
  });

  describe("listAll", () => {
    it("orders by the order field ascending", async () => {
      subcategoriesCol.queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      await SubcategoryRepository.listAll();
      expect(subcategoriesCol.orderBy).toHaveBeenCalledWith("order", "asc");
    });

    it("maps every doc in the snapshot", async () => {
      subcategoriesCol.queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          { id: "s1", data: () => ({ categoryType: "despesa", name: "A", order: 0 }) },
          { id: "s2", data: () => ({ categoryType: "despesa", name: "B", order: 1 }) },
        ],
      });
      const result = await SubcategoryRepository.listAll();
      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({ subcategoryId: "s1", name: "A" });
    });
  });

  describe("getById", () => {
    it("maps the stored document to a DTO", async () => {
      subcategoriesCol
        .refFor("sub-1")
        .get.mockResolvedValueOnce(
          snap(true, "sub-1", { categoryType: "custo", name: "Servidores", order: 2 }),
        );
      expect(await SubcategoryRepository.getById("sub-1")).toEqual({
        subcategoryId: "sub-1",
        categoryType: "custo",
        name: "Servidores",
        order: 2,
      });
    });

    it("throws not-found when the subcategory doesn't exist", async () => {
      subcategoriesCol
        .refFor("missing")
        .get.mockResolvedValueOnce(snap(false, "missing"));
      await expect(
        SubcategoryRepository.getById("missing"),
      ).rejects.toMatchObject({ code: "not-found" });
    });
  });

  describe("save", () => {
    it("assigns order 0 for the first subcategory of a category", async () => {
      const ref = subcategoriesCol.refFor("auto-0");
      ref.get.mockResolvedValue(
        snap(true, "auto-0", { categoryType: "despesa", name: "Aluguel", order: 0 }),
      );
      subcategoriesCol.queryGet.mockResolvedValueOnce({ empty: true, docs: [] });

      await SubcategoryRepository.save({
        categoryType: "despesa",
        name: "Aluguel",
      });

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ order: 0 }),
        { merge: true },
      );
    });

    it("assigns the next order after the current highest in the category", async () => {
      const ref = subcategoriesCol.refFor("auto-0");
      ref.get.mockResolvedValue(
        snap(true, "auto-0", { categoryType: "despesa", name: "Novo", order: 4 }),
      );
      subcategoriesCol.queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [{ id: "s-top", data: () => ({ order: 3 }) }],
      });

      await SubcategoryRepository.save({
        categoryType: "despesa",
        name: "Novo",
      });

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ order: 4 }),
        { merge: true },
      );
    });

    it("respects an explicitly given order without querying for one", async () => {
      const ref = subcategoriesCol.refFor("auto-0");
      ref.get.mockResolvedValue(
        snap(true, "auto-0", { categoryType: "despesa", name: "Fixa", order: 9 }),
      );

      await SubcategoryRepository.save({
        categoryType: "despesa",
        name: "Fixa",
        order: 9,
      });

      expect(subcategoriesCol.where).not.toHaveBeenCalled();
      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ order: 9 }),
        { merge: true },
      );
    });

    it("trims the name and stores a lowercased nameIndex", async () => {
      const ref = subcategoriesCol.refFor("auto-0");
      ref.get.mockResolvedValue(
        snap(true, "auto-0", { categoryType: "despesa", name: "Aluguel", order: 0 }),
      );

      await SubcategoryRepository.save({
        categoryType: "despesa",
        name: "  Aluguel  ",
        order: 0,
      });

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Aluguel", nameIndex: "aluguel" }),
        { merge: true },
      );
    });

    it("throws not-found when updating a subcategory that doesn't exist", async () => {
      const ref = subcategoriesCol.refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        SubcategoryRepository.save({
          subcategoryId: "missing",
          categoryType: "despesa",
          name: "X",
        }),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.set).not.toHaveBeenCalled();
    });

    it("doesn't stamp createdAt when updating an existing subcategory", async () => {
      const ref = subcategoriesCol.refFor("sub-1");
      ref.get.mockResolvedValue(
        snap(true, "sub-1", { categoryType: "despesa", name: "X", order: 1 }),
      );

      await SubcategoryRepository.save({
        subcategoryId: "sub-1",
        categoryType: "despesa",
        name: "X",
        order: 1,
      });

      const [payload] = ref.set.mock.calls[0];
      expect(payload).not.toHaveProperty("createdAt");
    });
  });

  describe("findOrCreate", () => {
    it("returns the existing subcategory, matching the name case-insensitively", async () => {
      subcategoriesCol.queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          {
            id: "sub-existing",
            data: () => ({ categoryType: "proLabore", name: "Pró-labore", order: 0 }),
          },
        ],
      });

      const result = await SubcategoryRepository.findOrCreate(
        "proLabore",
        "  PRÓ-LABORE  ",
      );

      expect(result.subcategoryId).toBe("sub-existing");
      expect(subcategoriesCol.doc).not.toHaveBeenCalled();
    });

    it("creates the subcategory when no match exists", async () => {
      const ref = subcategoriesCol.refFor("auto-0");
      ref.get.mockResolvedValue(
        snap(true, "auto-0", { categoryType: "proLabore", name: "Pró-labore", order: 0 }),
      );
      subcategoriesCol.queryGet.mockResolvedValue({ empty: true, docs: [] });

      const result = await SubcategoryRepository.findOrCreate(
        "proLabore",
        "Pró-labore",
      );

      expect(result.subcategoryId).toBe("auto-0");
      expect(ref.set).toHaveBeenCalled();
    });
  });

  describe("delete", () => {
    it("removes a subcategory that isn't referenced by any transaction", async () => {
      const ref = subcategoriesCol.refFor("sub-1");
      ref.get.mockResolvedValueOnce(snap(true, "sub-1", { name: "X" }));
      transactionsCol.queryGet.mockResolvedValueOnce({ empty: true, docs: [] });

      await SubcategoryRepository.delete("sub-1");

      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found when the subcategory doesn't exist", async () => {
      const ref = subcategoriesCol.refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        SubcategoryRepository.delete("missing"),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.delete).not.toHaveBeenCalled();
    });

    it("blocks deletion with failed-precondition when the subcategory is in use", async () => {
      const ref = subcategoriesCol.refFor("sub-1");
      ref.get.mockResolvedValueOnce(snap(true, "sub-1", { name: "X" }));
      transactionsCol.queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [{ id: "t1", data: () => ({}) }],
      });

      await expect(
        SubcategoryRepository.delete("sub-1"),
      ).rejects.toMatchObject({ code: "failed-precondition" });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });
});
