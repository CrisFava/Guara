import { beforeEach, describe, expect, it, vi } from "vitest";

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

const leadsCol: any = {
  doc: vi.fn((id?: string) => refFor(id ?? `auto-${autoId++}`)),
  get: vi.fn(async () => ({ empty: true, docs: [] as any[] })),
};

const companyDoc = { collection: vi.fn(() => leadsCol) };
const mockDatabase = {
  collection: vi.fn(() => ({ doc: vi.fn(() => companyDoc) })),
};

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { LeadRepository } = await import("../../src/repositories/lead.repository");

const COMPANY_ID = "company-1";

function storedLead(overrides: Record<string, unknown> = {}) {
  return {
    companyId: COMPANY_ID,
    funnelId: "funnel-1",
    status: "leads",
    name: "João",
    phone: "11999999999",
    ...overrides,
  };
}

function snap(exists: boolean, id: string, data?: Record<string, unknown>) {
  return { exists, id, data: () => data };
}

describe("LeadRepository", () => {
  beforeEach(() => {
    refs.clear();
    autoId = 0;
    vi.clearAllMocks();
    leadsCol.get.mockResolvedValue({ empty: true, docs: [] });
  });

  describe("save", () => {
    it("creates a lead with the default status when none is given", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedLead()));

      await LeadRepository.save(COMPANY_ID, "u1", {} as any, "leads");

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ status: "leads", companyId: COMPANY_ID }),
        { merge: true },
      );
    });

    it("honors an explicit status over the default", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedLead()));

      await LeadRepository.save(
        COMPANY_ID,
        "u1",
        { status: "propostas" } as any,
        "leads",
      );

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ status: "propostas" }),
        { merge: true },
      );
    });

    it("applies array and boolean defaults on create", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedLead()));

      await LeadRepository.save(COMPANY_ID, "u1", {} as any, "leads");

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({
          tagIds: [],
          assignedTo: [],
          neighborhoods: [],
          preferences: [],
          acceptsNearbyNeighborhoods: false,
          hasApprovedOrSimulatedCredit: false,
          decidesAlone: true,
          consultedOtherRealtor: false,
        }),
        { merge: true },
      );
    });

    it("applies the wide-open default price range on create", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedLead()));

      await LeadRepository.save(COMPANY_ID, "u1", {} as any, "leads");

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({ priceMin: 0, priceMax: 1_000_000_000 }),
        { merge: true },
      );
    });

    it("stamps createdBy and an 'aberto' dealStatus only on create", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedLead()));

      await LeadRepository.save(COMPANY_ID, "u1", {} as any, "leads");

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload.createdBy).toBe("u1");
      expect(payload.dealStatus).toBe("aberto");
    });

    it("doesn't reset dealStatus or createdBy when updating", async () => {
      const ref = refFor("lead-1");
      ref.get.mockResolvedValue(snap(true, "lead-1", storedLead()));

      await LeadRepository.save(
        COMPANY_ID,
        "u1",
        { leadId: "lead-1" } as any,
        "leads",
      );

      const [payload] = ref.set.mock.calls[0] as any;
      expect(payload).not.toHaveProperty("dealStatus");
      expect(payload).not.toHaveProperty("createdBy");
    });

    it("throws not-found when updating a lead that doesn't exist", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        LeadRepository.save(
          COMPANY_ID,
          "u1",
          { leadId: "missing" } as any,
          "leads",
        ),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.set).not.toHaveBeenCalled();
    });

    it("keeps explicitly provided values instead of the defaults", async () => {
      const ref = refFor("auto-0");
      ref.get.mockResolvedValue(snap(true, "auto-0", storedLead()));

      await LeadRepository.save(
        COMPANY_ID,
        "u1",
        {
          tagIds: ["tag-1"],
          priceMin: 100,
          priceMax: 500,
          decidesAlone: false,
        } as any,
        "leads",
      );

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({
          tagIds: ["tag-1"],
          priceMin: 100,
          priceMax: 500,
          decidesAlone: false,
        }),
        { merge: true },
      );
    });
  });

  describe("listByCompany", () => {
    it("maps leads with DTO defaults applied", async () => {
      leadsCol.get.mockResolvedValueOnce({
        empty: false,
        docs: [{ id: "lead-1", data: () => storedLead() }],
      });

      const result = await LeadRepository.listByCompany(COMPANY_ID);

      expect(result[0]).toMatchObject({
        leadId: "lead-1",
        dealStatus: "aberto",
        tagIds: [],
        decidesAlone: true,
        createdAt: 0,
      });
    });

    it("returns an empty array when the company has no leads", async () => {
      leadsCol.get.mockResolvedValueOnce({ empty: true, docs: [] });
      expect(await LeadRepository.listByCompany(COMPANY_ID)).toEqual([]);
    });
  });

  describe("getById", () => {
    it("maps the stored lead", async () => {
      refFor("lead-1").get.mockResolvedValueOnce(
        snap(true, "lead-1", storedLead({ dealStatus: "ganho" })),
      );
      const result = await LeadRepository.getById(COMPANY_ID, "lead-1");
      expect(result).toMatchObject({ leadId: "lead-1", dealStatus: "ganho" });
    });

    it("throws not-found when the lead doesn't exist", async () => {
      refFor("missing").get.mockResolvedValueOnce(snap(false, "missing"));
      await expect(
        LeadRepository.getById(COMPANY_ID, "missing"),
      ).rejects.toMatchObject({ code: "not-found" });
    });
  });

  describe("updateStatus", () => {
    it("moves the lead to another column", async () => {
      const ref = refFor("lead-1");
      ref.get.mockResolvedValueOnce(snap(true, "lead-1", storedLead()));

      await LeadRepository.updateStatus(COMPANY_ID, "lead-1", "visitas");

      expect(ref.update).toHaveBeenCalledWith(
        expect.objectContaining({ status: "visitas" }),
      );
    });

    it("throws not-found when the lead doesn't exist", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        LeadRepository.updateStatus(COMPANY_ID, "missing", "visitas"),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.update).not.toHaveBeenCalled();
    });
  });

  describe("updateDealStatus", () => {
    it("records the new deal status", async () => {
      const ref = refFor("lead-1");
      ref.get.mockResolvedValueOnce(snap(true, "lead-1", storedLead()));

      await LeadRepository.updateDealStatus(COMPANY_ID, "lead-1", "ganho");

      expect(ref.update).toHaveBeenCalledWith(
        expect.objectContaining({ dealStatus: "ganho" }),
      );
    });

    it("throws not-found when the lead doesn't exist", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        LeadRepository.updateDealStatus(COMPANY_ID, "missing", "perdido"),
      ).rejects.toMatchObject({ code: "not-found" });
    });
  });

  describe("delete", () => {
    it("removes an existing lead", async () => {
      const ref = refFor("lead-1");
      ref.get.mockResolvedValueOnce(snap(true, "lead-1", storedLead()));

      await LeadRepository.delete(COMPANY_ID, "lead-1");

      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found without deleting when the lead is missing", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce(snap(false, "missing"));

      await expect(
        LeadRepository.delete(COMPANY_ID, "missing"),
      ).rejects.toMatchObject({ code: "not-found" });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });
});
