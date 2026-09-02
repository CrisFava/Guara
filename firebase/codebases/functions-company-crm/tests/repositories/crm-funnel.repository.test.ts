import { beforeEach, describe, expect, it, vi } from "vitest";

function makeDocRef(id: string) {
  return {
    id,
    get: vi.fn(),
    set: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    collection: vi.fn(() => columnsCol),
  };
}

let autoId = 0;
const refs = new Map<string, ReturnType<typeof makeDocRef>>();
function refFor(id: string) {
  if (!refs.has(id)) refs.set(id, makeDocRef(id));
  return refs.get(id)!;
}

const columnsCol: any = {
  doc: vi.fn((id: string) => ({ id })),
  get: vi.fn(async () => ({ empty: true, docs: [] as any[] })),
};

const funnelsCol: any = {
  doc: vi.fn((id?: string) => refFor(id ?? `auto-${autoId++}`)),
  get: vi.fn(async () => ({ empty: true, docs: [] as any[] })),
};

const leadsQueryGet = vi.fn(async () => ({ docs: [] as any[], size: 0 }));
const leadsQuery: any = { where: vi.fn(() => leadsQuery), get: leadsQueryGet };
const leadsCol: any = { where: vi.fn(() => leadsQuery) };

const companyDoc = {
  collection: vi.fn((name: string) => {
    if (name === "crm_funnels") return funnelsCol;
    if (name === "leads") return leadsCol;
    throw new Error(`unexpected subcollection: ${name}`);
  }),
};

const txGet = vi.fn();
const txSet = vi.fn();
const batchUpdate = vi.fn();
const batchDelete = vi.fn();
const batchCommit = vi.fn().mockResolvedValue(undefined);

const mockDatabase = {
  collection: vi.fn(() => ({ doc: vi.fn(() => companyDoc) })),
  runTransaction: vi.fn(async (cb: (t: any) => unknown) =>
    cb({ get: txGet, set: txSet }),
  ),
  batch: vi.fn(() => ({
    update: batchUpdate,
    delete: batchDelete,
    commit: batchCommit,
  })),
};

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const mockListAllColumns = vi.fn();
vi.mock("../../src/repositories/crm-column.repository", () => ({
  CrmColumnRepository: { listAll: mockListAllColumns },
}));

const { CrmFunnelRepository } = await import(
  "../../src/repositories/crm-funnel.repository"
);
const { DEFAULT_CRM_FUNNEL_NAME } = await import(
  "../../src/types/crm-funnel.document"
);

const COMPANY_ID = "company-1";

function funnelDoc(id: string, data: Record<string, unknown>) {
  return { id, data: () => data, ref: { id } };
}

describe("CrmFunnelRepository", () => {
  beforeEach(() => {
    refs.clear();
    autoId = 0;
    vi.clearAllMocks();
    funnelsCol.get.mockResolvedValue({ empty: true, docs: [] });
    columnsCol.get.mockResolvedValue({ empty: true, docs: [] });
    leadsQueryGet.mockResolvedValue({ docs: [], size: 0 });
    mockListAllColumns.mockResolvedValue([{ columnId: "leads" }]);
  });

  describe("listAll", () => {
    it("seeds a default funnel when the company has none", async () => {
      txGet.mockResolvedValueOnce({ empty: true, docs: [] });

      const result = await CrmFunnelRepository.listAll(COMPANY_ID);

      expect(txSet).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          name: DEFAULT_CRM_FUNNEL_NAME,
          order: 0,
          isDefault: true,
        }),
      );
      expect(result).toEqual([
        expect.objectContaining({ name: DEFAULT_CRM_FUNNEL_NAME, isDefault: true }),
      ]);
    });

    it("returns existing funnels sorted by order, seeding nothing", async () => {
      txGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          funnelDoc("f2", { name: "Segundo", order: 2 }),
          funnelDoc("f1", { name: "Primeiro", order: 0, isDefault: true }),
        ],
      });

      const result = await CrmFunnelRepository.listAll(COMPANY_ID);

      expect(result.map((f) => f.funnelId)).toEqual(["f1", "f2"]);
      expect(txSet).not.toHaveBeenCalled();
    });

    it("defaults isDefault to false when not stored", async () => {
      txGet.mockResolvedValueOnce({
        empty: false,
        docs: [funnelDoc("f1", { name: "Funil", order: 0 })],
      });

      const result = await CrmFunnelRepository.listAll(COMPANY_ID);

      expect(result[0].isDefault).toBe(false);
    });
  });

  describe("save", () => {
    it("assigns order 0 for the first funnel and marks it non-default", async () => {
      funnelsCol.get.mockResolvedValueOnce({ empty: true, docs: [] });
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue({
        id: "auto-0",
        exists: true,
        data: () => ({ name: "Novo", order: 0 }),
      });

      await CrmFunnelRepository.save(COMPANY_ID, { name: "Novo" } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ order: 0, isDefault: false }),
        { merge: true },
      );
    });

    it("assigns the next order after the current maximum", async () => {
      funnelsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [funnelDoc("f1", { order: 3 }), funnelDoc("f2", { order: 1 })],
      });
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue({
        id: "auto-0",
        exists: true,
        data: () => ({ name: "Novo", order: 4 }),
      });

      await CrmFunnelRepository.save(COMPANY_ID, { name: "Novo" } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ order: 4 }),
        { merge: true },
      );
    });

    it("doesn't reset isDefault when updating an existing funnel", async () => {
      const ref = refFor("f1");
      ref.get.mockResolvedValue({
        id: "f1",
        exists: true,
        data: () => ({ name: "Renomeado", order: 0, isDefault: true }),
      });

      await CrmFunnelRepository.save(COMPANY_ID, {
        funnelId: "f1",
        name: "Renomeado",
      } as any);

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload).not.toHaveProperty("isDefault");
    });

    it("throws not-found when updating a funnel that doesn't exist", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce({ exists: false });

      await expect(
        CrmFunnelRepository.save(COMPANY_ID, {
          funnelId: "missing",
          name: "X",
        } as any),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.set).not.toHaveBeenCalled();
    });
  });

  describe("delete", () => {
    it("throws not-found when the funnel doesn't exist", async () => {
      funnelsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [funnelDoc("other", { order: 0 })],
      });

      await expect(
        CrmFunnelRepository.delete(COMPANY_ID, "missing"),
      ).rejects.toMatchObject({ code: "not-found" });
    });

    it("refuses to delete the default funnel", async () => {
      funnelsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [
          funnelDoc("f1", { order: 0, isDefault: true }),
          funnelDoc("f2", { order: 1 }),
        ],
      });

      await expect(
        CrmFunnelRepository.delete(COMPANY_ID, "f1"),
      ).rejects.toMatchObject({ code: "failed-precondition" });
    });

    it("refuses to delete the last remaining funnel", async () => {
      funnelsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [funnelDoc("only", { order: 0 })],
      });

      await expect(
        CrmFunnelRepository.delete(COMPANY_ID, "only"),
      ).rejects.toMatchObject({ code: "failed-precondition" });
    });

    it("cascades the funnel's columns and reports no move when it had no leads", async () => {
      funnelsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [funnelDoc("f1", { order: 0 }), funnelDoc("f2", { order: 1 })],
      });
      columnsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [{ ref: { id: "col-1" } }],
      });
      leadsQueryGet.mockResolvedValueOnce({ docs: [], size: 0 });

      const result = await CrmFunnelRepository.delete(COMPANY_ID, "f2");

      expect(batchDelete).toHaveBeenCalledWith({ id: "col-1" });
      expect(batchCommit).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ movedTo: null });
    });

    it("reassigns leads to the lowest-order remaining funnel's first column", async () => {
      funnelsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [
          funnelDoc("f-high", { order: 9 }),
          funnelDoc("f-low", { order: 1 }),
          funnelDoc("f-target", { order: 5 }),
        ],
      });
      mockListAllColumns.mockResolvedValueOnce([{ columnId: "leads" }]);
      leadsQueryGet.mockResolvedValueOnce({
        docs: [{ ref: { id: "lead-1" } }],
        size: 1,
      });

      const result = await CrmFunnelRepository.delete(COMPANY_ID, "f-target");

      expect(mockListAllColumns).toHaveBeenCalledWith(COMPANY_ID, "f-low");
      expect(batchUpdate).toHaveBeenCalledWith(
        { id: "lead-1" },
        expect.objectContaining({ funnelId: "f-low", status: "leads" }),
      );
      expect(result).toEqual({ movedTo: "f-low" });
    });

    it("falls back to an empty status when the fallback funnel has no columns", async () => {
      funnelsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [funnelDoc("f1", { order: 0 }), funnelDoc("f2", { order: 1 })],
      });
      mockListAllColumns.mockResolvedValueOnce([]);
      leadsQueryGet.mockResolvedValueOnce({
        docs: [{ ref: { id: "lead-1" } }],
        size: 1,
      });

      await CrmFunnelRepository.delete(COMPANY_ID, "f2");

      expect(batchUpdate).toHaveBeenCalledWith(
        { id: "lead-1" },
        expect.objectContaining({ status: "" }),
      );
    });
  });
});
