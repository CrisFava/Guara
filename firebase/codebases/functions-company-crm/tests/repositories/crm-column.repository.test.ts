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
function refFor(id: string) {
  if (!refs.has(id)) refs.set(id, makeDocRef(id));
  return refs.get(id)!;
}

const columnsCol: any = {
  doc: vi.fn((id?: string) => refFor(id ?? `auto-${autoId++}`)),
  get: vi.fn(async () => ({ empty: true, docs: [] as any[], size: 0 })),
};

const leadsQueryGet = vi.fn(async () => ({ docs: [] as any[], size: 0 }));
const leadsQuery: any = {
  where: vi.fn(() => leadsQuery),
  get: leadsQueryGet,
};
const leadsCol: any = { where: vi.fn(() => leadsQuery) };

const funnelDoc = { collection: vi.fn(() => columnsCol) };
const funnelsCol = { doc: vi.fn(() => funnelDoc) };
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

const { CrmColumnRepository } = await import(
  "../../src/repositories/crm-column.repository"
);
const { DEFAULT_CRM_COLUMNS } = await import(
  "../../src/types/crm-column.document"
);

const COMPANY_ID = "company-1";
const FUNNEL_ID = "funnel-1";

function columnDoc(id: string, data: Record<string, unknown>) {
  return { id, data: () => data, ref: { id } };
}

describe("CrmColumnRepository", () => {
  beforeEach(() => {
    refs.clear();
    autoId = 0;
    vi.clearAllMocks();
    columnsCol.get.mockResolvedValue({ empty: true, docs: [], size: 0 });
    leadsQueryGet.mockResolvedValue({ docs: [], size: 0 });
  });

  describe("listAll", () => {
    it("seeds the fixed default columns when the funnel has none", async () => {
      txGet.mockResolvedValueOnce({ empty: true, docs: [] });

      const result = await CrmColumnRepository.listAll(COMPANY_ID, FUNNEL_ID);

      expect(txSet).toHaveBeenCalledTimes(DEFAULT_CRM_COLUMNS.length);
      expect(result).toHaveLength(DEFAULT_CRM_COLUMNS.length);
    });

    it("returns the seeded columns ordered by their order field", async () => {
      txGet.mockResolvedValueOnce({ empty: true, docs: [] });
      const result = await CrmColumnRepository.listAll(COMPANY_ID, FUNNEL_ID);
      const orders = result.map((c) => c.order);
      expect([...orders]).toEqual([...orders].sort((a, b) => a - b));
    });

    it("returns existing columns sorted by order, seeding nothing", async () => {
      txGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          columnDoc("c2", { name: "Propostas", order: 3, isFixed: false }),
          columnDoc("c1", { name: "Leads", order: 0, isFixed: true }),
        ],
      });

      const result = await CrmColumnRepository.listAll(COMPANY_ID, FUNNEL_ID);

      expect(result.map((c) => c.columnId)).toEqual(["c1", "c2"]);
      expect(txSet).not.toHaveBeenCalled();
    });

    it("defaults isFixed to false for columns that don't store it", async () => {
      txGet.mockResolvedValueOnce({
        empty: false,
        docs: [columnDoc("c1", { name: "Custom", order: 1 })],
      });

      const result = await CrmColumnRepository.listAll(COMPANY_ID, FUNNEL_ID);

      expect(result[0].isFixed).toBe(false);
    });
  });

  describe("save", () => {
    it("assigns order 0 for the first column", async () => {
      columnsCol.get.mockResolvedValueOnce({ empty: true, docs: [] });
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue({
        id: "auto-0",
        exists: true,
        data: () => ({ name: "Nova", order: 0 }),
      });

      await CrmColumnRepository.save(COMPANY_ID, FUNNEL_ID, {
        name: "Nova",
      } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ order: 0, isFixed: false }),
        { merge: true },
      );
    });

    it("assigns the next order after the current maximum", async () => {
      columnsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [columnDoc("c1", { order: 4 }), columnDoc("c2", { order: 2 })],
      });
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue({
        id: "auto-0",
        exists: true,
        data: () => ({ name: "Nova", order: 5 }),
      });

      await CrmColumnRepository.save(COMPANY_ID, FUNNEL_ID, {
        name: "Nova",
      } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ order: 5 }),
        { merge: true },
      );
    });

    it("respects an explicitly given order", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue({
        id: "auto-0",
        exists: true,
        data: () => ({ name: "Nova", order: 9 }),
      });

      await CrmColumnRepository.save(COMPANY_ID, FUNNEL_ID, {
        name: "Nova",
        order: 9,
      } as any);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ order: 9 }),
        { merge: true },
      );
    });

    it("doesn't re-stamp isFixed/createdAt when updating", async () => {
      const ref = refFor("col-1");
      ref.get.mockResolvedValue({
        id: "col-1",
        exists: true,
        data: () => ({ name: "Renomeada", order: 1 }),
      });

      await CrmColumnRepository.save(COMPANY_ID, FUNNEL_ID, {
        columnId: "col-1",
        name: "Renomeada",
        order: 1,
      } as any);

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload).not.toHaveProperty("isFixed");
      expect(payload).not.toHaveProperty("createdAt");
    });

    it("throws not-found when updating a column that doesn't exist", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce({ exists: false });

      await expect(
        CrmColumnRepository.save(COMPANY_ID, FUNNEL_ID, {
          columnId: "missing",
          name: "X",
        } as any),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.set).not.toHaveBeenCalled();
    });
  });

  describe("delete", () => {
    it("throws not-found when the column doesn't exist", async () => {
      columnsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [columnDoc("other", { order: 0, isFixed: false })],
      });

      await expect(
        CrmColumnRepository.delete(COMPANY_ID, FUNNEL_ID, "missing"),
      ).rejects.toMatchObject({ code: "not-found" });
    });

    it("refuses to delete a fixed column", async () => {
      columnsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [
          columnDoc("leads", { order: 0, isFixed: true }),
          columnDoc("c2", { order: 1, isFixed: false }),
        ],
      });

      await expect(
        CrmColumnRepository.delete(COMPANY_ID, FUNNEL_ID, "leads"),
      ).rejects.toMatchObject({ code: "failed-precondition" });
    });

    it("refuses to delete the last remaining column", async () => {
      columnsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [columnDoc("only", { order: 0, isFixed: false })],
      });

      await expect(
        CrmColumnRepository.delete(COMPANY_ID, FUNNEL_ID, "only"),
      ).rejects.toMatchObject({ code: "failed-precondition" });
    });

    it("deletes the column and reports no move when it held no leads", async () => {
      columnsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [
          columnDoc("c1", { order: 0, isFixed: false }),
          columnDoc("c2", { order: 1, isFixed: false }),
        ],
      });
      leadsQueryGet.mockResolvedValueOnce({ docs: [], size: 0 });

      const result = await CrmColumnRepository.delete(
        COMPANY_ID,
        FUNNEL_ID,
        "c2",
      );

      expect(batchDelete).toHaveBeenCalled();
      expect(batchCommit).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ movedTo: null });
    });

    it("moves the column's leads to the lowest-order remaining column", async () => {
      columnsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [
          columnDoc("c-high", { order: 5, isFixed: false }),
          columnDoc("c-low", { order: 1, isFixed: false }),
          columnDoc("c-target", { order: 3, isFixed: false }),
        ],
      });
      leadsQueryGet.mockResolvedValueOnce({
        docs: [{ ref: { id: "lead-1" } }],
        size: 1,
      });

      const result = await CrmColumnRepository.delete(
        COMPANY_ID,
        FUNNEL_ID,
        "c-target",
      );

      expect(batchUpdate).toHaveBeenCalledWith(
        { id: "lead-1" },
        expect.objectContaining({ status: "c-low" }),
      );
      expect(result).toEqual({ movedTo: "c-low" });
    });

    it("only moves leads of the same funnel and column", async () => {
      columnsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [
          columnDoc("c1", { order: 0, isFixed: false }),
          columnDoc("c2", { order: 1, isFixed: false }),
        ],
      });
      leadsQueryGet.mockResolvedValueOnce({ docs: [], size: 0 });

      await CrmColumnRepository.delete(COMPANY_ID, FUNNEL_ID, "c2");

      expect(leadsCol.where).toHaveBeenCalledWith("funnelId", "==", FUNNEL_ID);
      expect(leadsQuery.where).toHaveBeenCalledWith("status", "==", "c2");
    });
  });
});
