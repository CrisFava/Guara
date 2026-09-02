import { beforeEach, describe, expect, it, vi } from "vitest";

const mockWhere = vi.fn();
const mockLimit = vi.fn();
const mockGet = vi.fn();
const mockDoc = vi.fn();
const mockSet = vi.fn();

const mockLeadsCollection = {
  where: mockWhere,
  doc: mockDoc,
};

const mockCompanyDoc = vi.fn(() => ({ collection: vi.fn(() => mockLeadsCollection) }));
const mockCompaniesCollection = { doc: mockCompanyDoc };

const mockDatabase = {
  collection: vi.fn((name: string) => {
    if (name === "companies") return mockCompaniesCollection;
    throw new Error(`unexpected collection: ${name}`);
  }),
};

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { LeadIngestRepository } = await import(
  "../../src/repositories/lead-ingest.repository"
);

const COMPANY_ID = "c4f1e8a2b6d94f0e8a1c2b3d4e5f6a7b";

describe("LeadIngestRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWhere.mockReturnValue({ limit: mockLimit });
    mockLimit.mockReturnValue({ get: mockGet });
    mockDoc.mockReturnValue({ id: "novo-lead-id", set: mockSet });
  });

  describe("existsByExternalId", () => {
    it("devolve true quando já existe um lead com o mesmo externalLeadId", async () => {
      mockGet.mockResolvedValueOnce({ empty: false });

      const exists = await LeadIngestRepository.existsByExternalId(
        COMPANY_ID,
        "leadgen-123",
      );

      expect(exists).toBe(true);
      expect(mockWhere).toHaveBeenCalledWith("externalLeadId", "==", "leadgen-123");
    });

    it("devolve false quando não existe nenhum lead com esse externalLeadId", async () => {
      mockGet.mockResolvedValueOnce({ empty: true });

      const exists = await LeadIngestRepository.existsByExternalId(
        COMPANY_ID,
        "leadgen-123",
      );

      expect(exists).toBe(false);
    });
  });

  describe("create", () => {
    it("cria o lead com os defaults e os campos de origem do Facebook preenchidos", async () => {
      mockSet.mockResolvedValueOnce(undefined);

      const leadId = await LeadIngestRepository.create(COMPANY_ID, {
        funnelId: "funnel-1",
        status: "leads",
        originId: "origin-1",
        tagIds: ["tag-1"],
        name: "João da Silva",
        phone: "+5511999998888",
        email: "joao@example.com",
        externalLeadId: "leadgen-123",
        sourcePageId: "page-1",
        sourceFormId: "form-1",
      });

      expect(leadId).toBe("novo-lead-id");
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          companyId: COMPANY_ID,
          funnelId: "funnel-1",
          status: "leads",
          dealStatus: "aberto",
          originId: "origin-1",
          tagIds: ["tag-1"],
          name: "João da Silva",
          phone: "+5511999998888",
          email: "joao@example.com",
          businessType: "outro",
          source: "facebook_ads",
          externalLeadId: "leadgen-123",
          sourcePageId: "page-1",
          sourceFormId: "form-1",
          createdBy: "facebook-lead-webhook",
        }),
      );
    });
  });
});
