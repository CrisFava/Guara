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

const { TransactionRepository } = await import(
  "../../src/repositories/transaction.repository"
);

const DUE = Date.UTC(2026, 0, 15);
const ACCRUAL = Date.UTC(2026, 0, 1);

function storedDoc(overrides: Record<string, unknown> = {}) {
  return {
    type: "saida",
    status: "previsto",
    category: "despesa",
    amount: 100,
    paymentMethod: "pix",
    accountId: "acc-1",
    accountName: "Conta",
    dueDate: Timestamp.fromMillis(DUE),
    accrualDate: Timestamp.fromMillis(ACCRUAL),
    ...overrides,
  };
}

function snap(exists: boolean, id: string, data?: Record<string, unknown>) {
  return { exists, id, data: () => data };
}

function queryDoc(id: string, data: Record<string, unknown>) {
  return {
    id,
    data: () => data,
    get: (field: string) => (data as any)[field],
  };
}

const saveInput = {
  type: "saida" as const,
  category: "despesa" as const,
  amount: 100,
  paymentMethod: "pix" as const,
  accountId: "acc-1",
  accountName: "Conta",
  dueDate: DUE,
  accrualDate: ACCRUAL,
  createdBy: "u1",
};

describe("TransactionRepository", () => {
  beforeEach(() => {
    refs.clear();
    autoId = 0;
    vi.clearAllMocks();
    queryGet.mockResolvedValue({ empty: true, docs: [] });
  });

  describe("save", () => {
    it("defaults a new transaction to previsto/manual and stamps createdBy", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedDoc()));

      await TransactionRepository.save(saveInput);

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "previsto",
          origin: "manual",
          createdBy: "u1",
        }),
        { merge: true },
      );
    });

    it("honors an explicit status/paidDate/externalId on create", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedDoc()));

      await TransactionRepository.save({
        ...saveInput,
        status: "realizado",
        paidDate: DUE,
        externalId: "asaas:123",
        origin: "asaas",
      });

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "realizado",
          externalId: "asaas:123",
          origin: "asaas",
        }),
        { merge: true },
      );
    });

    it("ignores status/origin/externalId when updating an existing transaction", async () => {
      const ref = refFor("txn-1");
      ref.get.mockResolvedValue(snap(true, "txn-1", storedDoc()));

      await TransactionRepository.save({
        ...saveInput,
        transactionId: "txn-1",
        status: "realizado",
        origin: "asaas",
        externalId: "asaas:999",
      });

      const [payload] = ref.set.mock.calls[0];
      expect(payload).not.toHaveProperty("status");
      expect(payload).not.toHaveProperty("origin");
      expect(payload).not.toHaveProperty("externalId");
      expect(payload).not.toHaveProperty("createdBy");
    });

    it("throws not-found when updating a transaction that doesn't exist", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        TransactionRepository.save({ ...saveInput, transactionId: "missing" }),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.set).not.toHaveBeenCalled();
    });

    it("builds searchTokens from companyName, subcategoryName and description", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedDoc()));

      await TransactionRepository.save({
        ...saveInput,
        companyName: "Empresa X",
        subcategoryName: "Aluguel",
        description: "Sala comercial",
      });

      const [payload] = ref.set.mock.calls[0] as any;
      expect(Array.isArray(payload.searchTokens)).toBe(true);
      expect(payload.searchTokens.length).toBeGreaterThan(0);
    });

    it("stores dueDate and accrualDate as Firestore Timestamps", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedDoc()));

      await TransactionRepository.save(saveInput);

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload.dueDate.toMillis()).toBe(DUE);
      expect(payload.accrualDate.toMillis()).toBe(ACCRUAL);
    });
  });

  describe("getById", () => {
    it("maps timestamps to millis", async () => {
      refFor("txn-1").get.mockResolvedValueOnce(
        snap(true, "txn-1", storedDoc({ paidDate: Timestamp.fromMillis(DUE) })),
      );
      const result = await TransactionRepository.getById("txn-1");
      expect(result).toMatchObject({
        transactionId: "txn-1",
        dueDate: DUE,
        accrualDate: ACCRUAL,
        paidDate: DUE,
      });
    });

    it("falls back to dueDate for legacy docs with no accrualDate", async () => {
      refFor("txn-old").get.mockResolvedValueOnce(
        snap(true, "txn-old", storedDoc({ accrualDate: undefined })),
      );
      const result = await TransactionRepository.getById("txn-old");
      expect(result.accrualDate).toBe(DUE);
    });

    it("defaults createdAt/updatedAt to 0 when absent", async () => {
      refFor("txn-1").get.mockResolvedValueOnce(
        snap(true, "txn-1", storedDoc()),
      );
      const result = await TransactionRepository.getById("txn-1");
      expect(result.createdAt).toBe(0);
      expect(result.updatedAt).toBe(0);
    });

    it("throws not-found when the transaction doesn't exist", async () => {
      refFor("missing").get.mockResolvedValueOnce(snap(false, "missing"));
      await expect(
        TransactionRepository.getById("missing"),
      ).rejects.toMatchObject({ code: "not-found" });
    });
  });

  describe("findByExternalId", () => {
    it("returns undefined when nothing matches", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      expect(
        await TransactionRepository.findByExternalId("asaas:none"),
      ).toBeUndefined();
    });

    it("returns the first match as a DTO", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [queryDoc("txn-1", storedDoc({ externalId: "asaas:1" }))],
      });
      const result = await TransactionRepository.findByExternalId("asaas:1");
      expect(result).toMatchObject({ transactionId: "txn-1", externalId: "asaas:1" });
    });
  });

  describe("listByGroupId", () => {
    it("maps every transaction in the group", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          queryDoc("t1", storedDoc({ installmentIndex: 1 })),
          queryDoc("t2", storedDoc({ installmentIndex: 2 })),
        ],
      });
      const result = await TransactionRepository.listByGroupId("group-1");
      expect(result.map((t) => t.installmentIndex)).toEqual([1, 2]);
    });

    it("returns an empty array for a group with no transactions", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      expect(await TransactionRepository.listByGroupId("group-x")).toEqual([]);
    });
  });

  describe("listByAccrualRange", () => {
    it("queries a half-open accrualDate range", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      await TransactionRepository.listByAccrualRange(ACCRUAL, DUE);
      expect(mockCollection.where).toHaveBeenCalledWith(
        "accrualDate",
        ">=",
        expect.anything(),
      );
      expect(query.where).toHaveBeenCalledWith(
        "accrualDate",
        "<",
        expect.anything(),
      );
    });
  });

  describe("markPaid / unmarkPaid", () => {
    it("marks a transaction realizado with a paidDate", async () => {
      const ref = refFor("txn-1");
      ref.get.mockResolvedValue(
        snap(true, "txn-1", storedDoc({ status: "realizado" })),
      );

      await TransactionRepository.markPaid("txn-1", DUE);

      expect(ref.update).toHaveBeenCalledWith(
        expect.objectContaining({ status: "realizado" }),
      );
    });

    it("throws not-found when marking a missing transaction as paid", async () => {
      refFor("missing").get.mockResolvedValueOnce(snap(false, "missing"));
      await expect(
        TransactionRepository.markPaid("missing", DUE),
      ).rejects.toMatchObject({ code: "not-found" });
    });

    it("reverts a transaction to previsto and clears paidDate", async () => {
      const ref = refFor("txn-1");
      ref.get.mockResolvedValue(snap(true, "txn-1", storedDoc()));

      await TransactionRepository.unmarkPaid("txn-1");

      const [payload] = ref.update.mock.calls[0] as any;
      expect(payload.status).toBe("previsto");
      expect(payload).toHaveProperty("paidDate");
    });

    it("throws not-found when unmarking a missing transaction", async () => {
      refFor("missing").get.mockResolvedValueOnce(snap(false, "missing"));
      await expect(
        TransactionRepository.unmarkPaid("missing"),
      ).rejects.toMatchObject({ code: "not-found" });
    });
  });

  describe("delete", () => {
    it("returns the DTO before removing the doc", async () => {
      const ref = refFor("txn-1");
      ref.get.mockResolvedValueOnce(snap(true, "txn-1", storedDoc()));

      const result = await TransactionRepository.delete("txn-1");

      expect(result.transactionId).toBe("txn-1");
      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found without deleting when the transaction is missing", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        TransactionRepository.delete("missing"),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });

  describe("listPage", () => {
    it("derives 'atrasado' for overdue previsto transactions", async () => {
      const overdue = Date.now() - 86400000;
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          queryDoc(
            "t-late",
            storedDoc({
              status: "previsto",
              dueDate: Timestamp.fromMillis(overdue),
            }),
          ),
        ],
      });

      const page = await TransactionRepository.listPage({
        limit: 10,
        filters: { status: "atrasado" },
      } as any);

      expect(page.items[0].status).toBe("atrasado");
    });

    it("filters the in-memory fallback by the requested accrual period", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          queryDoc("t-in", storedDoc({ accrualDate: Timestamp.fromMillis(ACCRUAL) })),
          queryDoc(
            "t-out",
            storedDoc({ accrualDate: Timestamp.fromMillis(Date.UTC(2025, 0, 1)) }),
          ),
        ],
      });

      const page = await TransactionRepository.listPage({
        limit: 10,
        filters: {
          status: "previsto",
          periodStart: ACCRUAL,
          periodEnd: Date.UTC(2026, 1, 1),
        },
      } as any);

      expect(page.items.map((i) => i.transactionId)).toEqual(["t-in"]);
    });

    it("matches the in-memory search against stored searchTokens", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          queryDoc("t-match", storedDoc({ searchTokens: ["aluguel"] })),
          queryDoc("t-miss", storedDoc({ searchTokens: ["energia"] })),
        ],
      });

      const page = await TransactionRepository.listPage({
        limit: 10,
        filters: { status: "previsto", search: "  ALUGUEL " },
      } as any);

      expect(page.items.map((i) => i.transactionId)).toEqual(["t-match"]);
    });

    it("returns a nextCursor when the in-memory fallback has more rows than the limit", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [
          queryDoc("t1", storedDoc()),
          queryDoc("t2", storedDoc()),
          queryDoc("t3", storedDoc()),
        ],
      });

      const page = await TransactionRepository.listPage({
        limit: 2,
        filters: { status: "previsto" },
      } as any);

      expect(page.items).toHaveLength(2);
      expect(page.nextCursor).toBeTruthy();
    });

    it("uses cursor-based pagination when no dueDate range is needed", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [queryDoc("t1", storedDoc())],
      });

      const page = await TransactionRepository.listPage({
        limit: 10,
        filters: { type: "saida" },
      } as any);

      expect(query.orderBy).toHaveBeenCalled();
      expect(page.items).toHaveLength(1);
      expect(page.nextCursor).toBeNull();
    });
  });
});
