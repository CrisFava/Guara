import { beforeEach, describe, expect, it, vi } from "vitest";
import { Timestamp } from "firebase-admin/firestore";

function makeDocRef(id: string) {
  return {
    id,
    get: vi.fn(),
    set: vi.fn().mockResolvedValue(undefined),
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
const query: any = { where: vi.fn(() => query), get: queryGet };
const tasksCol: any = {
  doc: vi.fn((id?: string) => refFor(id ?? `auto-${autoId++}`)),
  where: vi.fn(() => query),
};

const companyDoc = { collection: vi.fn(() => tasksCol) };
const mockDatabase = {
  collection: vi.fn(() => ({ doc: vi.fn(() => companyDoc) })),
};

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { CompanyInternalTaskRepository } = await import(
  "../../src/repositories/company-internal-task.repository"
);
const { DEFAULT_COMPANY_INTERNAL_TASK_COLOR } = await import(
  "../../src/types/company-internal-task.document"
);

const COMPANY_ID = "company-1";
const UID = "u1";
const DUE = Date.UTC(2026, 0, 15);

function storedTask(overrides: Record<string, unknown> = {}) {
  return {
    companyId: COMPANY_ID,
    createdBy: UID,
    title: "Ligar para cliente",
    dueDate: Timestamp.fromMillis(DUE),
    ...overrides,
  };
}

function snap(exists: boolean, id: string, data?: Record<string, unknown>) {
  return { exists, id, data: () => data };
}

describe("CompanyInternalTaskRepository", () => {
  beforeEach(() => {
    refs.clear();
    autoId = 0;
    vi.clearAllMocks();
    queryGet.mockResolvedValue({ docs: [] });
  });

  describe("listByUser", () => {
    it("filters by the creating user", async () => {
      queryGet.mockResolvedValueOnce({ docs: [] });
      await CompanyInternalTaskRepository.listByUser(COMPANY_ID, UID);
      expect(tasksCol.where).toHaveBeenCalledWith("createdBy", "==", UID);
    });

    it("maps tasks, converting dueDate to millis", async () => {
      queryGet.mockResolvedValueOnce({
        docs: [{ id: "t1", data: () => storedTask() }],
      });

      const result = await CompanyInternalTaskRepository.listByUser(
        COMPANY_ID,
        UID,
      );

      expect(result[0]).toMatchObject({
        companyInternalTaskId: "t1",
        dueDate: DUE,
        createdAt: 0,
      });
    });

    it("falls back to the default color when none is stored", async () => {
      queryGet.mockResolvedValueOnce({
        docs: [{ id: "t1", data: () => storedTask() }],
      });

      const result = await CompanyInternalTaskRepository.listByUser(
        COMPANY_ID,
        UID,
      );

      expect(result[0].color).toBe(DEFAULT_COMPANY_INTERNAL_TASK_COLOR);
    });

    it("returns an empty array when the user has no internal tasks", async () => {
      queryGet.mockResolvedValueOnce({ docs: [] });
      expect(
        await CompanyInternalTaskRepository.listByUser(COMPANY_ID, UID),
      ).toEqual([]);
    });
  });

  describe("save", () => {
    it("creates a task owned by the calling user", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedTask()));

      await CompanyInternalTaskRepository.save(COMPANY_ID, UID, {
        title: "Ligar para cliente",
        dueDate: DUE,
      } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({
          companyId: COMPANY_ID,
          createdBy: UID,
          createdAt: expect.anything(),
        }),
        { merge: true },
      );
    });

    it("applies the default color when none is given", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedTask()));

      await CompanyInternalTaskRepository.save(COMPANY_ID, UID, {
        title: "X",
        dueDate: DUE,
      } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({
          color: DEFAULT_COMPANY_INTERNAL_TASK_COLOR,
        }),
        { merge: true },
      );
    });

    it("stores dueDate as a Firestore Timestamp", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedTask()));

      await CompanyInternalTaskRepository.save(COMPANY_ID, UID, {
        title: "X",
        dueDate: DUE,
      } as any);

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload.dueDate.toMillis()).toBe(DUE);
    });

    it("updates a task owned by the caller without re-stamping createdAt", async () => {
      const ref = refFor("t1");
      ref.get.mockResolvedValue(snap(true, "t1", storedTask()));

      await CompanyInternalTaskRepository.save(COMPANY_ID, UID, {
        companyInternalTaskId: "t1",
        title: "Novo título",
        dueDate: DUE,
      } as any);

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload).not.toHaveProperty("createdAt");
    });

    it("refuses to update a task owned by another user", async () => {
      const ref = refFor("t1");
      ref.get.mockResolvedValueOnce(
        snap(true, "t1", storedTask({ createdBy: "someone-else" })),
      );

      await expect(
        CompanyInternalTaskRepository.save(COMPANY_ID, UID, {
          companyInternalTaskId: "t1",
          title: "X",
          dueDate: DUE,
        } as any),
      ).rejects.toMatchObject({ code: "permission-denied" });
      expect(ref.set).not.toHaveBeenCalled();
    });

    it("refuses to update a task that doesn't exist", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        CompanyInternalTaskRepository.save(COMPANY_ID, UID, {
          companyInternalTaskId: "missing",
          title: "X",
          dueDate: DUE,
        } as any),
      ).rejects.toMatchObject({ code: "permission-denied" });
    });
  });

  describe("delete", () => {
    it("removes a task owned by the caller", async () => {
      const ref = refFor("t1");
      ref.get.mockResolvedValueOnce(snap(true, "t1", storedTask()));

      await CompanyInternalTaskRepository.delete(COMPANY_ID, UID, "t1");

      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("refuses to delete a task owned by another user", async () => {
      const ref = refFor("t1");
      ref.get.mockResolvedValueOnce(
        snap(true, "t1", storedTask({ createdBy: "someone-else" })),
      );

      await expect(
        CompanyInternalTaskRepository.delete(COMPANY_ID, UID, "t1"),
      ).rejects.toMatchObject({ code: "permission-denied" });
      expect(ref.delete).not.toHaveBeenCalled();
    });

    it("refuses to delete a task that doesn't exist", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        CompanyInternalTaskRepository.delete(COMPANY_ID, UID, "missing"),
      ).rejects.toMatchObject({ code: "permission-denied" });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });
});
