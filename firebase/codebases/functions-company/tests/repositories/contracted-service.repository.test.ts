import { beforeEach, describe, expect, it, vi } from "vitest";

function makeDocRef(id: string) {
  return { id, set: vi.fn().mockResolvedValue(undefined) };
}

let autoId = 0;
const refs = new Map<string, ReturnType<typeof makeDocRef>>();
const queryGet = vi.fn(async () => ({ empty: true, docs: [] as any[] }));
const query: any = {
  where: vi.fn(() => query),
  limit: vi.fn(() => query),
  get: queryGet,
};
const mockCollection: any = {
  doc: vi.fn((id?: string) => {
    const key = id ?? `auto-${autoId++}`;
    if (!refs.has(key)) refs.set(key, makeDocRef(key));
    return refs.get(key)!;
  }),
  get: vi.fn(async () => ({ empty: true, docs: [] as any[] })),
  where: vi.fn(() => query),
  limit: vi.fn(() => query),
};
function refFor(id: string) {
  if (!refs.has(id)) refs.set(id, makeDocRef(id));
  return refs.get(id)!;
}

const mockDatabase = { collection: vi.fn(() => mockCollection) };

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { ContractedServiceRepository } = await import(
  "../../src/repositories/contracted-service.repository"
);

describe("ContractedServiceRepository", () => {
  beforeEach(() => {
    refs.clear();
    autoId = 0;
    vi.clearAllMocks();
    queryGet.mockResolvedValue({ empty: true, docs: [] });
  });

  describe("listAll", () => {
    it("sorts services by name", async () => {
      mockCollection.get.mockResolvedValueOnce({
        empty: false,
        docs: [
          { id: "s2", data: () => ({ name: "Tráfego pago" }) },
          { id: "s1", data: () => ({ name: "Consultoria" }) },
        ],
      });
      const result = await ContractedServiceRepository.listAll();
      expect(result.map((s) => s.name)).toEqual([
        "Consultoria",
        "Tráfego pago",
      ]);
    });

    it("returns an empty array when nothing is registered", async () => {
      mockCollection.get.mockResolvedValueOnce({ empty: true, docs: [] });
      expect(await ContractedServiceRepository.listAll()).toEqual([]);
    });

    it("maps the doc id into serviceId", async () => {
      mockCollection.get.mockResolvedValueOnce({
        empty: false,
        docs: [{ id: "svc-1", data: () => ({ name: "SEO" }) }],
      });
      const result = await ContractedServiceRepository.listAll();
      expect(result[0]).toEqual({ serviceId: "svc-1", name: "SEO" });
    });
  });

  describe("save", () => {
    it("creates a new service, trimming the name and storing a nameIndex", async () => {
      const ref = refFor("auto-0");
      const result = await ContractedServiceRepository.save("  Consultoria  ");

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Consultoria",
          nameIndex: "consultoria",
        }),
      );
      expect(result).toEqual({ serviceId: "auto-0", name: "Consultoria" });
    });

    it("returns the existing service instead of creating a duplicate", async () => {
      queryGet.mockResolvedValueOnce({
        empty: false,
        docs: [{ id: "svc-existing", data: () => ({ name: "Consultoria" }) }],
      });

      const result = await ContractedServiceRepository.save("CONSULTORIA");

      expect(result).toEqual({
        serviceId: "svc-existing",
        name: "Consultoria",
      });
      expect(mockCollection.doc).not.toHaveBeenCalled();
    });

    it("matches the duplicate check case-insensitively and ignoring surrounding spaces", async () => {
      queryGet.mockResolvedValueOnce({ empty: true, docs: [] });
      await ContractedServiceRepository.save("  Tráfego Pago ");
      expect(mockCollection.where).toHaveBeenCalledWith(
        "nameIndex",
        "==",
        "tráfego pago",
      );
    });
  });
});
