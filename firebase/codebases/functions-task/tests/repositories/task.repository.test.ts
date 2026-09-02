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

const queryGet = vi.fn(async () => ({ docs: [] as any[] }));
const query: any = {
  where: vi.fn(() => query),
  orderBy: vi.fn(() => query),
  limit: vi.fn(() => query),
  startAfter: vi.fn(() => query),
  get: queryGet,
};
const mockCollection: any = {
  doc: vi.fn((id?: string) => refFor(id ?? `auto-${autoId++}`)),
  where: vi.fn(() => query),
  orderBy: vi.fn(() => query),
  limit: vi.fn(() => query),
  startAfter: vi.fn(() => query),
  get: queryGet,
};

const mockDatabase = { collection: vi.fn(() => mockCollection) };

vi.mock("functions-shared", async () => {
  const pagination = await import(
    "../../../functions-shared/src/utils/pagination.util"
  );
  const board = await import(
    "../../../functions-shared/src/domain/admin-tasks-board/admin-tasks-board.document"
  );
  return {
    database: mockDatabase,
    ...pagination,
    APPROVED_COLUMN_ID: board.APPROVED_COLUMN_ID,
  };
});

const { TaskRepository } = await import("../../src/repositories/task.repository");
const { APPROVED_COLUMN_ID } = await import("functions-shared");

const DUE = Date.UTC(2026, 0, 15);

function storedTask(overrides: Record<string, unknown> = {}) {
  return {
    companyId: "company-1",
    title: "Post feed",
    status: "todo",
    dueDate: Timestamp.fromMillis(DUE),
    createdBy: "u1",
    ...overrides,
  };
}

function snap(exists: boolean, id: string, data?: Record<string, unknown>) {
  return { exists, id, data: () => data };
}

function queryDoc(id: string, data: Record<string, unknown>) {
  return { id, data: () => data, get: (field: string) => (data as any)[field] };
}

describe("TaskRepository", () => {
  beforeEach(() => {
    refs.clear();
    autoId = 0;
    vi.clearAllMocks();
    queryGet.mockResolvedValue({ docs: [] });
  });

  describe("save", () => {
    it("creates a task with array defaults and a createdAt stamp", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedTask()));

      await TaskRepository.save({
        companyId: "company-1",
        title: "Post feed",
        dueDate: DUE,
        createdBy: "u1",
      } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({
          tags: [],
          assignedTo: [],
          referenceLinks: [],
          referenceImages: [],
          hasMedia: false,
          subcategoryId: null,
          createdAt: expect.anything(),
        }),
        { merge: true },
      );
    });

    it("marks hasMedia when reference images are given", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedTask()));

      await TaskRepository.save({
        companyId: "company-1",
        title: "X",
        dueDate: DUE,
        createdBy: "u1",
        referenceImages: ["a.png"],
      } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ hasMedia: true }),
        { merge: true },
      );
    });

    it("doesn't re-stamp createdAt when updating an existing task", async () => {
      const ref = refFor("task-1");
      ref.get.mockResolvedValue(snap(true, "task-1", storedTask()));

      await TaskRepository.save({
        taskId: "task-1",
        companyId: "company-1",
        title: "X",
        dueDate: DUE,
        createdBy: "u1",
      } as any);

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload).not.toHaveProperty("createdAt");
    });

    it("stores dueDate as a Firestore Timestamp", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedTask()));

      await TaskRepository.save({
        companyId: "company-1",
        title: "X",
        dueDate: DUE,
        createdBy: "u1",
      } as any);

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload.dueDate.toMillis()).toBe(DUE);
    });
  });

  describe("getById", () => {
    it("maps the stored task", async () => {
      refFor("task-1").get.mockResolvedValueOnce(
        snap(true, "task-1", storedTask({ categoryId: "feed" })),
      );
      const result = await TaskRepository.getById("task-1");
      expect(result).toMatchObject({ taskId: "task-1", categoryId: "feed" });
    });

    it("falls back to the legacy type field for the category", async () => {
      refFor("task-1").get.mockResolvedValueOnce(
        snap(true, "task-1", storedTask({ type: "stories" })),
      );
      const result = await TaskRepository.getById("task-1");
      expect(result.categoryId).toBe("stories");
    });

    it("falls back to an empty categoryId when neither field is stored", async () => {
      refFor("task-1").get.mockResolvedValueOnce(
        snap(true, "task-1", storedTask()),
      );
      const result = await TaskRepository.getById("task-1");
      expect(result.categoryId).toBe("");
    });

    it("throws not-found when the task doesn't exist", async () => {
      refFor("missing").get.mockResolvedValueOnce(snap(false, "missing"));
      await expect(TaskRepository.getById("missing")).rejects.toMatchObject({
        code: "not-found",
      });
    });
  });

  describe("listAll", () => {
    it("orders tasks by dueDate ascending", async () => {
      queryGet.mockResolvedValueOnce({ docs: [] });
      await TaskRepository.listAll();
      expect(mockCollection.orderBy).toHaveBeenCalledWith("dueDate", "asc");
    });

    it("maps every task in the snapshot", async () => {
      queryGet.mockResolvedValueOnce({
        docs: [queryDoc("t1", storedTask()), queryDoc("t2", storedTask())],
      });
      expect(await TaskRepository.listAll()).toHaveLength(2);
    });
  });

  describe("listDeliveriesPage", () => {
    it("only returns approved tasks", async () => {
      queryGet.mockResolvedValueOnce({ docs: [] });
      await TaskRepository.listDeliveriesPage({ limit: 10 } as any);
      expect(mockCollection.where).toHaveBeenCalledWith(
        "status",
        "==",
        APPROVED_COLUMN_ID,
      );
    });

    it("restricts to the given companyIds", async () => {
      queryGet.mockResolvedValueOnce({ docs: [] });
      await TaskRepository.listDeliveriesPage({
        limit: 10,
        filters: { companyIds: ["c1", "c2"] },
      } as any);
      expect(query.where).toHaveBeenCalledWith("companyId", "in", ["c1", "c2"]);
    });

    it("caps the companyIds filter at Firestore's 30-value 'in' limit", async () => {
      queryGet.mockResolvedValueOnce({ docs: [] });
      const companyIds = Array.from({ length: 40 }, (_, i) => `c${i}`);

      await TaskRepository.listDeliveriesPage({
        limit: 10,
        filters: { companyIds },
      } as any);

      const [, , ids] = query.where.mock.calls[0];
      expect(ids).toHaveLength(30);
    });

    it("skips the company filter when the list is empty", async () => {
      queryGet.mockResolvedValueOnce({ docs: [] });
      await TaskRepository.listDeliveriesPage({
        limit: 10,
        filters: { companyIds: [] },
      } as any);
      expect(query.where).not.toHaveBeenCalled();
    });

    it("returns a nextCursor when there are more rows than the limit", async () => {
      const updatedAt = Timestamp.fromMillis(DUE);
      queryGet.mockResolvedValueOnce({
        docs: [
          queryDoc("t1", storedTask({ updatedAt })),
          queryDoc("t2", storedTask({ updatedAt })),
          queryDoc("t3", storedTask({ updatedAt })),
        ],
      });

      const page = await TaskRepository.listDeliveriesPage({ limit: 2 } as any);

      expect(page.items).toHaveLength(2);
      expect(page.nextCursor).toBeTruthy();
    });
  });

  describe("listWithMedia", () => {
    it("filters by hasMedia and orders by createdAt", async () => {
      queryGet.mockResolvedValueOnce({ docs: [] });
      await TaskRepository.listWithMedia();
      expect(mockCollection.where).toHaveBeenCalledWith("hasMedia", "==", true);
      expect(query.orderBy).toHaveBeenCalledWith("createdAt", "asc");
    });
  });

  describe("updateStatus", () => {
    it("updates the status of an existing task", async () => {
      const ref = refFor("task-1");
      ref.get.mockResolvedValueOnce(snap(true, "task-1", storedTask()));

      await TaskRepository.updateStatus("task-1", "doing");

      expect(ref.update).toHaveBeenCalledWith(
        expect.objectContaining({ status: "doing" }),
      );
    });

    it("throws not-found when the task doesn't exist", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        TaskRepository.updateStatus("missing", "doing"),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.update).not.toHaveBeenCalled();
    });
  });

  describe("delete", () => {
    it("returns the task DTO before removing it", async () => {
      const ref = refFor("task-1");
      ref.get.mockResolvedValueOnce(snap(true, "task-1", storedTask()));

      const result = await TaskRepository.delete("task-1");

      expect(result.taskId).toBe("task-1");
      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found without deleting when the task is missing", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(TaskRepository.delete("missing")).rejects.toMatchObject({
        code: "not-found",
      });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });

  describe("clearMedia", () => {
    it("clears the images and the hasMedia flag", async () => {
      await TaskRepository.clearMedia("task-1");
      expect(refFor("task-1").update).toHaveBeenCalledWith(
        expect.objectContaining({ hasMedia: false, referenceImages: [] }),
      );
    });
  });

  describe("listByCompany", () => {
    it("filters by companyId and orders by dueDate", async () => {
      queryGet.mockResolvedValueOnce({ docs: [] });
      await TaskRepository.listByCompany("company-1");
      expect(mockCollection.where).toHaveBeenCalledWith(
        "companyId",
        "==",
        "company-1",
      );
      expect(query.orderBy).toHaveBeenCalledWith("dueDate", "asc");
    });
  });

  describe("listByCompanyAndMonth", () => {
    it("queries a half-open dueDate range for the month", async () => {
      queryGet.mockResolvedValueOnce({ docs: [] });
      await TaskRepository.listByCompanyAndMonth("company-1", 2026, 0);
      expect(query.where).toHaveBeenCalledWith(
        "dueDate",
        ">=",
        expect.anything(),
      );
      expect(query.where).toHaveBeenCalledWith(
        "dueDate",
        "<",
        expect.anything(),
      );
    });
  });

  describe("updateImages", () => {
    it("replaces the images of a task belonging to the company", async () => {
      const ref = refFor("task-1");
      ref.get.mockResolvedValueOnce(snap(true, "task-1", storedTask()));

      await TaskRepository.updateImages("task-1", "company-1", ["a.png"]);

      expect(ref.update).toHaveBeenCalledWith(
        expect.objectContaining({
          referenceImages: ["a.png"],
          hasMedia: true,
        }),
      );
    });

    it("clears hasMedia when the new image list is empty", async () => {
      const ref = refFor("task-1");
      ref.get.mockResolvedValueOnce(snap(true, "task-1", storedTask()));

      await TaskRepository.updateImages("task-1", "company-1", []);

      expect(ref.update).toHaveBeenCalledWith(
        expect.objectContaining({ hasMedia: false }),
      );
    });

    it("refuses to touch a task from another company", async () => {
      const ref = refFor("task-1");
      ref.get.mockResolvedValueOnce(
        snap(true, "task-1", storedTask({ companyId: "other-company" })),
      );

      await expect(
        TaskRepository.updateImages("task-1", "company-1", ["a.png"]),
      ).rejects.toMatchObject({ code: "permission-denied" });
      expect(ref.update).not.toHaveBeenCalled();
    });

    it("throws not-found when the task doesn't exist", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        TaskRepository.updateImages("missing", "company-1", []),
      ).rejects.toMatchObject({ code: "not-found" });
    });
  });
});
