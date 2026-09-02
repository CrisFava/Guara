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
    get: vi.fn(async () => ({ empty: true, docs: [] as any[] })),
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

const accountsCol = makeCollection();
const transactionsCol = makeCollection();

const mockDatabase = {
  collection: vi.fn((name: string) => {
    if (name === "finance_accounts") return accountsCol;
    if (name === "finance_transactions") return transactionsCol;
    throw new Error(`unexpected collection: ${name}`);
  }),
};

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { AccountRepository } = await import(
  "../../src/repositories/account.repository"
);

function snap(exists: boolean, id: string, data?: Record<string, unknown>) {
  return { exists, id, data: () => data };
}

describe("AccountRepository", () => {
  beforeEach(() => {
    accountsCol.reset();
    transactionsCol.reset();
    vi.clearAllMocks();
    accountsCol.queryGet.mockResolvedValue({ empty: true, docs: [] });
    transactionsCol.queryGet.mockResolvedValue({ empty: true, docs: [] });
  });

  describe("listAll", () => {
    it("sorts accounts by name", async () => {
      accountsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [
          { id: "b", data: () => ({ name: "Zeta" }) },
          { id: "a", data: () => ({ name: "Alpha" }) },
        ],
      });
      const result = await AccountRepository.listAll();
      expect(result.map((a) => a.name)).toEqual(["Alpha", "Zeta"]);
    });

    it("returns an empty array when there are no accounts", async () => {
      accountsCol.get.mockResolvedValueOnce({ empty: true, docs: [] });
      expect(await AccountRepository.listAll()).toEqual([]);
    });
  });

  describe("getById", () => {
    it("maps the stored document to a DTO", async () => {
      accountsCol
        .refFor("acc-1")
        .get.mockResolvedValueOnce(
          snap(true, "acc-1", { name: "Conta", bankCode: "001", pixKey: "x" }),
        );
      const result = await AccountRepository.getById("acc-1");
      expect(result).toMatchObject({
        accountId: "acc-1",
        name: "Conta",
        bankCode: "001",
        pixKey: "x",
      });
    });

    it("throws not-found when the account doesn't exist", async () => {
      accountsCol
        .refFor("missing")
        .get.mockResolvedValueOnce(snap(false, "missing"));
      await expect(AccountRepository.getById("missing")).rejects.toMatchObject({
        code: "not-found",
      });
    });
  });

  describe("save", () => {
    it("creates a new account, storing a lowercased nameIndex", async () => {
      const ref = accountsCol.refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", { name: "Conta Nova" }));

      const result = await AccountRepository.save({ name: "Conta Nova" });

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Conta Nova", nameIndex: "conta nova" }),
      );
      expect(result.accountId).toBe("auto-0");
    });

    it("trims whitespace around the name before saving", async () => {
      const ref = accountsCol.refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", { name: "Conta" }));

      await AccountRepository.save({ name: "   Conta   " });

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Conta", nameIndex: "conta" }),
      );
    });

    it("returns the existing account instead of creating a duplicate name", async () => {
      accountsCol.queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [{ id: "acc-existing", data: () => ({ name: "Conta" }) }],
      });

      const result = await AccountRepository.save({ name: "conta" });

      expect(result.accountId).toBe("acc-existing");
      expect(accountsCol.refFor("auto-0").set).not.toHaveBeenCalled();
    });

    it("updates an existing account by id", async () => {
      const ref = accountsCol.refFor("acc-1");
      ref.get.mockResolvedValue(snap(true, "acc-1", { name: "Renomeada" }));

      const result = await AccountRepository.save({
        accountId: "acc-1",
        name: "Renomeada",
        bankCode: "341",
      });

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Renomeada", bankCode: "341" }),
        { merge: true },
      );
      expect(result.accountId).toBe("acc-1");
    });

    it("throws not-found when updating an account that doesn't exist", async () => {
      const ref = accountsCol.refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        AccountRepository.save({ accountId: "missing", name: "X" }),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.set).not.toHaveBeenCalled();
    });

    it("doesn't run the duplicate check when updating an existing account", async () => {
      const ref = accountsCol.refFor("acc-1");
      ref.get.mockResolvedValue(snap(true, "acc-1", { name: "Conta" }));

      await AccountRepository.save({ accountId: "acc-1", name: "Conta" });

      expect(accountsCol.where).not.toHaveBeenCalled();
    });
  });

  describe("delete", () => {
    it("removes an account that isn't referenced by any transaction", async () => {
      const ref = accountsCol.refFor("acc-1");
      ref.get.mockResolvedValueOnce(snap(true, "acc-1", { name: "Conta" }));
      transactionsCol.queryGet.mockResolvedValueOnce({ empty: true, docs: [] });

      await AccountRepository.delete("acc-1");

      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found when the account doesn't exist", async () => {
      const ref = accountsCol.refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(AccountRepository.delete("missing")).rejects.toMatchObject({
        code: "not-found",
      });
      expect(ref.delete).not.toHaveBeenCalled();
    });

    it("blocks deletion with failed-precondition when the account is in use", async () => {
      const ref = accountsCol.refFor("acc-1");
      ref.get.mockResolvedValueOnce(snap(true, "acc-1", { name: "Conta" }));
      transactionsCol.queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [{ id: "t1", data: () => ({}) }],
      });

      await expect(AccountRepository.delete("acc-1")).rejects.toMatchObject({
        code: "failed-precondition",
      });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });
});
