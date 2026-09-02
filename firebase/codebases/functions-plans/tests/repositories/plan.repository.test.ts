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
const refs = new Map<string, ReturnType<typeof makeDocRef>>();
const queryGet = vi.fn(async () => ({ empty: true, docs: [] as any[] }));
const query: any = {
  where: vi.fn(() => query),
  orderBy: vi.fn(() => query),
  limit: vi.fn(() => query),
  startAfter: vi.fn(() => query),
  get: queryGet,
};
const mockCollection: any = {
  doc: vi.fn((id?: string) => {
    const key = id ?? `auto-${autoId++}`;
    if (!refs.has(key)) refs.set(key, makeDocRef(key));
    return refs.get(key)!;
  }),
  where: vi.fn(() => query),
  orderBy: vi.fn(() => query),
  limit: vi.fn(() => query),
  startAfter: vi.fn(() => query),
  get: queryGet,
};
function refFor(id: string) {
  if (!refs.has(id)) refs.set(id, makeDocRef(id));
  return refs.get(id)!;
}

const mockDatabase = { collection: vi.fn(() => mockCollection) };

vi.mock("functions-shared", async () => {
  const pagination = await import(
    "../../../functions-shared/src/utils/pagination.util"
  );
  const search = await import("../../../functions-shared/src/utils/search.util");
  return { database: mockDatabase, ...pagination, ...search };
});

const { PlanRepository } = await import("../../src/repositories/plan.repository");

function snap(exists: boolean, id: string, data?: Record<string, unknown>) {
  return { exists, id, data: () => data };
}

function queryDoc(id: string, data: Record<string, unknown>) {
  return { id, data: () => data, get: (field: string) => (data as any)[field] };
}

const storedPlan = {
  name: "Plano Pro",
  billingType: "mensal",
  value: 500,
  features: ["a"],
  taskLimit: 10,
};

describe("PlanRepository", () => {
  beforeEach(() => {
    refs.clear();
    autoId = 0;
    vi.clearAllMocks();
    queryGet.mockResolvedValue({ empty: true, docs: [] });
  });

  describe("listAll", () => {
    it("orders plans by name ascending", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      await PlanRepository.listAll();
      expect(mockCollection.orderBy).toHaveBeenCalledWith("name", "asc");
    });

    it("maps stored plans, defaulting missing timestamps to 0", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [queryDoc("p1", storedPlan)],
      });
      const result = await PlanRepository.listAll();
      expect(result[0]).toMatchObject({
        planId: "p1",
        name: "Plano Pro",
        createdAt: 0,
        updatedAt: 0,
      });
    });

    it("converts stored timestamps to millis", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          queryDoc("p1", {
            ...storedPlan,
            createdAt: { toMillis: () => 1000 },
            updatedAt: { toMillis: () => 2000 },
          }),
        ],
      });
      const result = await PlanRepository.listAll();
      expect(result[0]).toMatchObject({ createdAt: 1000, updatedAt: 2000 });
    });
  });

  describe("listPage", () => {
    it("returns a page without a search filter", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [queryDoc("p1", storedPlan)],
      });
      const page = await PlanRepository.listPage({ limit: 10 } as any);
      expect(page.items).toHaveLength(1);
      expect(page.nextCursor).toBeNull();
    });

    it("filters by lowercased search token", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      await PlanRepository.listPage({
        limit: 10,
        filters: { search: "  PRO  " },
      } as any);
      expect(mockCollection.where).toHaveBeenCalledWith(
        "searchTokens",
        "array-contains",
        "pro",
      );
    });

    it("ignores a blank search string", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      await PlanRepository.listPage({
        limit: 10,
        filters: { search: "   " },
      } as any);
      expect(mockCollection.where).not.toHaveBeenCalled();
    });

    it("returns a nextCursor when there are more rows than the limit", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          queryDoc("p1", storedPlan),
          queryDoc("p2", storedPlan),
          queryDoc("p3", storedPlan),
        ],
      });
      const page = await PlanRepository.listPage({ limit: 2 } as any);
      expect(page.items).toHaveLength(2);
      expect(page.nextCursor).toBeTruthy();
    });
  });

  describe("save", () => {
    it("creates a new plan with createdAt and searchTokens", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedPlan));

      await PlanRepository.save({ name: "Plano Pro" } as any);

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload).toHaveProperty("createdAt");
      expect(Array.isArray(payload.searchTokens)).toBe(true);
    });

    it("updates an existing plan without stamping createdAt", async () => {
      const ref = refFor("plan-1");
      ref.get.mockResolvedValue(snap(true, "plan-1", storedPlan));

      await PlanRepository.save({ planId: "plan-1", name: "Plano Pro" } as any);

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload).not.toHaveProperty("createdAt");
    });

    it("throws not-found when updating a plan that doesn't exist", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        PlanRepository.save({ planId: "missing", name: "X" } as any),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.set).not.toHaveBeenCalled();
    });
  });

  describe("delete", () => {
    it("removes an existing plan", async () => {
      const ref = refFor("plan-1");
      ref.get.mockResolvedValueOnce(snap(true, "plan-1", storedPlan));

      await PlanRepository.delete("plan-1");

      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found without deleting when the plan is missing", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(PlanRepository.delete("missing")).rejects.toMatchObject({
        code: "not-found",
      });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });
});
