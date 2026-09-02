import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

function makeDocRef(id: string) {
  return {
    id,
    get: vi.fn(),
    set: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    collection: vi.fn(() => subcategoriesCol),
  };
}

let autoId = 0;
const categoryRefs = new Map<string, ReturnType<typeof makeDocRef>>();
function categoryRef(id: string) {
  if (!categoryRefs.has(id)) categoryRefs.set(id, makeDocRef(id));
  return categoryRefs.get(id)!;
}

let subAutoId = 0;
const subRefs = new Map<string, ReturnType<typeof makeDocRef>>();
function subRef(id: string) {
  if (!subRefs.has(id)) subRefs.set(id, makeDocRef(id));
  return subRefs.get(id)!;
}

const subQueryGet = vi.fn(async () => ({ empty: true, docs: [] as any[] }));
const subQuery: any = {
  orderBy: vi.fn(() => subQuery),
  limit: vi.fn(() => subQuery),
  get: subQueryGet,
};
const subcategoriesCol: any = {
  doc: vi.fn((id?: string) => subRef(id ?? `sub-auto-${subAutoId++}`)),
  orderBy: vi.fn(() => subQuery),
  get: subQueryGet,
};

const catQueryGet = vi.fn(async () => ({ empty: true, docs: [] as any[] }));
const catQuery: any = {
  orderBy: vi.fn(() => catQuery),
  limit: vi.fn(() => catQuery),
  get: catQueryGet,
};
const categoriesCol: any = {
  doc: vi.fn((id?: string) => categoryRef(id ?? `auto-${autoId++}`)),
  orderBy: vi.fn(() => catQuery),
  get: catQueryGet,
};

const tasksQueryGet = vi.fn(async () => ({ docs: [] as any[], size: 0 }));
const tasksQuery: any = { get: tasksQueryGet };
const tasksCol: any = { where: vi.fn(() => tasksQuery) };

const batchSet = vi.fn();
const batchUpdate = vi.fn();
const batchDelete = vi.fn();
const batchCommit = vi.fn().mockResolvedValue(undefined);

const mockAssertUniqueField = vi.fn(async () => undefined);
const mockDatabase = {
  collection: vi.fn((name: string) => {
    if (name === "task_categories") return categoriesCol;
    if (name === "tasks") return tasksCol;
    throw new Error(`unexpected collection: ${name}`);
  }),
  batch: vi.fn(() => ({
    set: batchSet,
    update: batchUpdate,
    delete: batchDelete,
    commit: batchCommit,
  })),
};

vi.mock("functions-shared", () => ({
  database: mockDatabase,
  assertUniqueField: mockAssertUniqueField,
}));

const { TaskCategoryRepository } = await import(
  "../../src/repositories/task-category.repository"
);
const { DEFAULT_TASK_CATEGORIES } = await import(
  "../../src/types/task-category.document"
);

function catDoc(id: string, data: Record<string, unknown>) {
  return { id, data: () => data, ref: { id } };
}

describe("TaskCategoryRepository", () => {
  beforeEach(() => {
    categoryRefs.clear();
    subRefs.clear();
    autoId = 0;
    subAutoId = 0;
    vi.clearAllMocks();
    catQueryGet.mockResolvedValue({ empty: true, docs: [] });
    subQueryGet.mockResolvedValue({ empty: true, docs: [] });
    tasksQueryGet.mockResolvedValue({ docs: [], size: 0 });
    mockAssertUniqueField.mockResolvedValue(undefined);
  });

  describe("listAll", () => {
    it("seeds the default categories when the collection is empty", async () => {
      catQueryGet
        .mockResolvedValueOnce({ empty: true, docs: [] })
        .mockResolvedValueOnce({ empty: false, docs: [] });

      await TaskCategoryRepository.listAll();

      expect(batchSet).toHaveBeenCalledTimes(DEFAULT_TASK_CATEGORIES.length);
      expect(batchCommit).toHaveBeenCalledTimes(1);
    });

    it("doesn't seed when categories already exist", async () => {
      catQueryGet.mockResolvedValueOnce({
        empty: false,
        docs: [catDoc("c1", { name: "Feed", color: "#f00", order: 0 })],
      });

      await TaskCategoryRepository.listAll();

      expect(batchSet).not.toHaveBeenCalled();
    });

    it("joins each category with its subcategories", async () => {
      catQueryGet.mockResolvedValueOnce({
        empty: false,
        docs: [catDoc("c1", { name: "Feed", color: "#f00", order: 0 })],
      });
      subQueryGet.mockResolvedValueOnce({
        empty: false,
        docs: [catDoc("s1", { name: "Carrossel", order: 0 })],
      });

      const result = await TaskCategoryRepository.listAll();

      expect(result[0]).toMatchObject({
        categoryId: "c1",
        subcategories: [{ subcategoryId: "s1", name: "Carrossel", order: 0 }],
      });
    });

    it("orders categories by their order field", async () => {
      catQueryGet.mockResolvedValueOnce({ empty: false, docs: [] });
      await TaskCategoryRepository.listAll();
      expect(categoriesCol.orderBy).toHaveBeenCalledWith("order", "asc");
    });
  });

  describe("saveCategory", () => {
    it("assigns order 0 for the first category", async () => {
      catQueryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      const ref = categoryRef("auto-0");
      ref.get.mockResolvedValue({
        id: "auto-0",
        exists: true,
        data: () => ({ name: "Feed", color: "#f00", order: 0 }),
      });

      await TaskCategoryRepository.saveCategory({
        name: "Feed",
        color: "#f00",
      } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ order: 0, createdAt: expect.anything() }),
        { merge: true },
      );
    });

    it("assigns the next order after the current highest", async () => {
      catQueryGet.mockResolvedValueOnce({
        empty: false,
        docs: [catDoc("c1", { order: 4 })],
      });
      const ref = categoryRef("auto-0");
      ref.get.mockResolvedValue({
        id: "auto-0",
        exists: true,
        data: () => ({ name: "Nova", color: "#0f0", order: 5 }),
      });

      await TaskCategoryRepository.saveCategory({
        name: "Nova",
        color: "#0f0",
      } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ order: 5 }),
        { merge: true },
      );
    });

    it("rejects a duplicate name", async () => {
      const ref = categoryRef("auto-0");
      ref.get.mockResolvedValue({ exists: true, data: () => ({}) });
      mockAssertUniqueField.mockRejectedValueOnce(
        new HttpsError("already-exists", "Esse nome de categoria já existe."),
      );

      await expect(
        TaskCategoryRepository.saveCategory({
          name: "Feed",
          color: "#f00",
        } as any),
      ).rejects.toMatchObject({ code: "already-exists" });
      expect(ref.set).not.toHaveBeenCalled();
    });

    it("rejects a duplicate color", async () => {
      const ref = categoryRef("auto-0");
      ref.get.mockResolvedValue({ exists: true, data: () => ({}) });
      mockAssertUniqueField
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(
          new HttpsError("already-exists", "Essa cor já existe."),
        );

      await expect(
        TaskCategoryRepository.saveCategory({
          name: "Nova",
          color: "#f00",
        } as any),
      ).rejects.toMatchObject({ code: "already-exists" });
    });

    it("excludes the category itself from the uniqueness checks when updating", async () => {
      const ref = categoryRef("c1");
      ref.get.mockResolvedValue({
        id: "c1",
        exists: true,
        data: () => ({ name: "Feed", color: "#f00", order: 0 }),
      });

      await TaskCategoryRepository.saveCategory({
        categoryId: "c1",
        name: "Feed",
        color: "#f00",
      } as any);

      expect(mockAssertUniqueField).toHaveBeenCalledWith(
        categoriesCol,
        "name",
        "Feed",
        expect.objectContaining({ excludeId: "c1" }),
      );
    });

    it("throws not-found when updating a category that doesn't exist", async () => {
      const ref = categoryRef("missing");
      ref.get.mockResolvedValueOnce({ exists: false });

      await expect(
        TaskCategoryRepository.saveCategory({
          categoryId: "missing",
          name: "X",
          color: "#000",
        } as any),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.set).not.toHaveBeenCalled();
    });
  });

  describe("deleteCategory", () => {
    it("throws not-found when the category doesn't exist", async () => {
      catQueryGet.mockResolvedValueOnce({
        empty: false,
        docs: [catDoc("other", { order: 0 })],
      });

      await expect(
        TaskCategoryRepository.deleteCategory("missing"),
      ).rejects.toMatchObject({ code: "not-found" });
    });

    it("refuses to delete the last remaining category", async () => {
      catQueryGet.mockResolvedValueOnce({
        empty: false,
        docs: [catDoc("only", { order: 0 })],
      });

      await expect(
        TaskCategoryRepository.deleteCategory("only"),
      ).rejects.toMatchObject({ code: "failed-precondition" });
    });

    it("deletes the category and reports no move when it had no tasks", async () => {
      catQueryGet.mockResolvedValueOnce({
        empty: false,
        docs: [catDoc("c1", { order: 0 }), catDoc("c2", { order: 1 })],
      });
      tasksQueryGet.mockResolvedValueOnce({ docs: [], size: 0 });

      const result = await TaskCategoryRepository.deleteCategory("c2");

      expect(batchDelete).toHaveBeenCalled();
      expect(result).toEqual({ movedTo: null });
    });

    it("reassigns tasks to the lowest-order remaining category and clears their subcategory", async () => {
      catQueryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          catDoc("c-high", { order: 9 }),
          catDoc("c-low", { order: 1 }),
          catDoc("c-target", { order: 5 }),
        ],
      });
      tasksQueryGet.mockResolvedValueOnce({
        docs: [{ ref: { id: "task-1" } }],
        size: 1,
      });

      const result = await TaskCategoryRepository.deleteCategory("c-target");

      expect(batchUpdate).toHaveBeenCalledWith(
        { id: "task-1" },
        expect.objectContaining({ categoryId: "c-low", subcategoryId: null }),
      );
      expect(result).toEqual({ movedTo: "c-low" });
    });

    it("cascades the category's subcategories", async () => {
      catQueryGet.mockResolvedValueOnce({
        empty: false,
        docs: [catDoc("c1", { order: 0 }), catDoc("c2", { order: 1 })],
      });
      subQueryGet.mockResolvedValueOnce({
        empty: false,
        docs: [{ ref: { id: "sub-1" } }],
      });

      await TaskCategoryRepository.deleteCategory("c2");

      expect(batchDelete).toHaveBeenCalledWith({ id: "sub-1" });
    });

    it("splits the writes across batches when over the 500-op limit", async () => {
      catQueryGet.mockResolvedValueOnce({
        empty: false,
        docs: [catDoc("c1", { order: 0 }), catDoc("c2", { order: 1 })],
      });
      tasksQueryGet.mockResolvedValueOnce({
        docs: Array.from({ length: 600 }, (_, i) => ({ ref: { id: `t${i}` } })),
        size: 600,
      });

      await TaskCategoryRepository.deleteCategory("c2");

      expect(batchCommit).toHaveBeenCalledTimes(2);
    });
  });

  describe("saveSubcategory", () => {
    it("throws not-found when the parent category doesn't exist", async () => {
      categoryRef("missing").get.mockResolvedValueOnce({ exists: false });

      await expect(
        TaskCategoryRepository.saveSubcategory({
          categoryId: "missing",
          name: "X",
        } as any),
      ).rejects.toMatchObject({ code: "not-found" });
    });

    it("assigns order 0 for the first subcategory", async () => {
      categoryRef("c1").get.mockResolvedValue({ exists: true, data: () => ({}) });
      subQueryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      const ref = subRef("sub-auto-0");
      ref.get.mockResolvedValue({
        id: "sub-auto-0",
        exists: true,
        data: () => ({ name: "Carrossel", order: 0 }),
      });

      await TaskCategoryRepository.saveSubcategory({
        categoryId: "c1",
        name: "Carrossel",
      } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ order: 0, createdAt: expect.anything() }),
        { merge: true },
      );
    });

    it("assigns the next order after the current highest", async () => {
      categoryRef("c1").get.mockResolvedValue({ exists: true, data: () => ({}) });
      subQueryGet.mockResolvedValueOnce({
        empty: false,
        docs: [catDoc("s1", { order: 2 })],
      });
      const ref = subRef("sub-auto-0");
      ref.get.mockResolvedValue({
        id: "sub-auto-0",
        exists: true,
        data: () => ({ name: "Novo", order: 3 }),
      });

      await TaskCategoryRepository.saveSubcategory({
        categoryId: "c1",
        name: "Novo",
      } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ order: 3 }),
        { merge: true },
      );
    });

    it("rejects a duplicate subcategory name", async () => {
      categoryRef("c1").get.mockResolvedValue({ exists: true, data: () => ({}) });
      const ref = subRef("sub-auto-0");
      ref.get.mockResolvedValue({ exists: true, data: () => ({}) });
      mockAssertUniqueField.mockRejectedValueOnce(
        new HttpsError("already-exists", "Esse nome de subcategoria já existe."),
      );

      await expect(
        TaskCategoryRepository.saveSubcategory({
          categoryId: "c1",
          name: "Carrossel",
        } as any),
      ).rejects.toMatchObject({ code: "already-exists" });
      expect(ref.set).not.toHaveBeenCalled();
    });

    it("throws not-found when updating a subcategory that doesn't exist", async () => {
      categoryRef("c1").get.mockResolvedValue({ exists: true, data: () => ({}) });
      const ref = subRef("missing");
      ref.get.mockResolvedValueOnce({ exists: false });

      await expect(
        TaskCategoryRepository.saveSubcategory({
          categoryId: "c1",
          subcategoryId: "missing",
          name: "X",
        } as any),
      ).rejects.toMatchObject({ code: "not-found" });
    });
  });

  describe("deleteSubcategory", () => {
    it("throws not-found when the subcategory doesn't exist", async () => {
      subRef("missing").get.mockResolvedValueOnce({ exists: false });

      await expect(
        TaskCategoryRepository.deleteSubcategory("c1", "missing"),
      ).rejects.toMatchObject({ code: "not-found" });
    });

    it("unlinks the tasks pointing at it and deletes it", async () => {
      subRef("s1").get.mockResolvedValueOnce({ exists: true, data: () => ({}) });
      tasksQueryGet.mockResolvedValueOnce({
        docs: [{ ref: { id: "task-1" } }],
        size: 1,
      });

      await TaskCategoryRepository.deleteSubcategory("c1", "s1");

      expect(batchUpdate).toHaveBeenCalledWith(
        { id: "task-1" },
        expect.objectContaining({ subcategoryId: null }),
      );
      expect(batchDelete).toHaveBeenCalledWith(subRef("s1"));
    });

    it("deletes it even when no task references it", async () => {
      subRef("s1").get.mockResolvedValueOnce({ exists: true, data: () => ({}) });
      tasksQueryGet.mockResolvedValueOnce({ docs: [], size: 0 });

      await TaskCategoryRepository.deleteSubcategory("c1", "s1");

      expect(batchUpdate).not.toHaveBeenCalled();
      expect(batchCommit).toHaveBeenCalledTimes(1);
    });
  });
});
