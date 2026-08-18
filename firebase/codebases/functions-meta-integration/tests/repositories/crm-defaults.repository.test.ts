import { beforeEach, describe, expect, it, vi } from "vitest";

let autoIdCounter = 0;

function makeCollectionRef(): { doc: ReturnType<typeof vi.fn> } {
  return {
    doc: vi.fn((id?: string) => ({
      id: id ?? `auto-id-${autoIdCounter++}`,
      collection: vi.fn(() => makeCollectionRef()),
    })),
  };
}

function makeSnap(docs: Array<{ id: string; data: Record<string, unknown> }>) {
  return {
    empty: docs.length === 0,
    docs: docs.map((d) => ({ id: d.id, data: () => d.data })),
  };
}

const mockCompanyDoc = vi.fn(() => ({ collection: vi.fn(() => makeCollectionRef()) }));
const mockCompaniesCollection = { doc: mockCompanyDoc };

const mockTransactionGet = vi.fn();
const mockTransactionSet = vi.fn();
const mockRunTransaction = vi.fn(
  async (cb: (t: { get: typeof mockTransactionGet; set: typeof mockTransactionSet }) => unknown) =>
    cb({ get: mockTransactionGet, set: mockTransactionSet }),
);

const mockDatabase = {
  collection: vi.fn((name: string) => {
    if (name === "companies") return mockCompaniesCollection;
    throw new Error(`unexpected collection: ${name}`);
  }),
  runTransaction: mockRunTransaction,
};

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { CrmDefaultsRepository } = await import(
  "../../src/repositories/crm-defaults.repository"
);

const COMPANY_ID = "c4f1e8a2b6d94f0e8a1c2b3d4e5f6a7b";

describe("CrmDefaultsRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    autoIdCounter = 0;
  });

  describe("getDefaultFunnelId", () => {
    it("semeia o funil padrão quando a empresa ainda não tem nenhum funil", async () => {
      mockTransactionGet.mockResolvedValueOnce(makeSnap([]));

      const funnelId = await CrmDefaultsRepository.getDefaultFunnelId(COMPANY_ID);

      expect(funnelId).toBeTruthy();
      expect(mockTransactionSet).toHaveBeenCalledWith(
        expect.objectContaining({ id: funnelId }),
        expect.objectContaining({
          companyId: COMPANY_ID,
          name: "Funil padrão",
          order: 0,
          isDefault: true,
        }),
      );
    });

    it("devolve o funil marcado como isDefault quando já existe", async () => {
      mockTransactionGet.mockResolvedValueOnce(
        makeSnap([
          { id: "funnel-custom", data: { isDefault: false } },
          { id: "funnel-default", data: { isDefault: true } },
        ]),
      );

      const funnelId = await CrmDefaultsRepository.getDefaultFunnelId(COMPANY_ID);

      expect(funnelId).toBe("funnel-default");
      expect(mockTransactionSet).not.toHaveBeenCalled();
    });
  });

  describe("getFirstColumnId", () => {
    it("semeia as 5 colunas fixas quando o funil ainda não tem nenhuma", async () => {
      mockTransactionGet.mockResolvedValueOnce(makeSnap([]));

      const columnId = await CrmDefaultsRepository.getFirstColumnId(
        COMPANY_ID,
        "funnel-default",
      );

      expect(columnId).toBe("leads");
      expect(mockTransactionSet).toHaveBeenCalledTimes(5);
      expect(mockTransactionSet).toHaveBeenCalledWith(
        expect.objectContaining({ id: "leads" }),
        expect.objectContaining({ name: "Leads", order: 0, isFixed: true }),
      );
    });

    it("devolve a coluna de menor order quando já existem colunas", async () => {
      mockTransactionGet.mockResolvedValueOnce(
        makeSnap([
          { id: "propostas", data: { order: 3 } },
          { id: "leads", data: { order: 0 } },
          { id: "visitas", data: { order: 2 } },
        ]),
      );

      const columnId = await CrmDefaultsRepository.getFirstColumnId(
        COMPANY_ID,
        "funnel-default",
      );

      expect(columnId).toBe("leads");
      expect(mockTransactionSet).not.toHaveBeenCalled();
    });
  });

  describe("getDefaultOriginId", () => {
    it("semeia as origens padrão e devolve o id de 'Meta Ads' quando a empresa não tem nenhuma origem", async () => {
      mockTransactionGet.mockResolvedValueOnce(makeSnap([]));

      const originId = await CrmDefaultsRepository.getDefaultOriginId(COMPANY_ID);

      expect(originId).toBeTruthy();
      expect(mockTransactionSet).toHaveBeenCalledTimes(6);
      expect(mockTransactionSet).toHaveBeenCalledWith(
        expect.objectContaining({ id: originId }),
        expect.objectContaining({ companyId: COMPANY_ID, name: "Meta Ads" }),
      );
    });

    it("devolve a origem 'Meta Ads' já existente sem semear nada", async () => {
      mockTransactionGet.mockResolvedValueOnce(
        makeSnap([
          { id: "origin-google", data: { name: "Google" } },
          { id: "origin-meta", data: { name: "Meta Ads" } },
        ]),
      );

      const originId = await CrmDefaultsRepository.getDefaultOriginId(COMPANY_ID);

      expect(originId).toBe("origin-meta");
      expect(mockTransactionSet).not.toHaveBeenCalled();
    });
  });
});
