import { beforeEach, describe, expect, it, vi } from "vitest";

function makeDocRef(id: string) {
  return { id, get: vi.fn(), set: vi.fn().mockResolvedValue(undefined) };
}

const refs = new Map<string, ReturnType<typeof makeDocRef>>();
function refFor(id: string) {
  if (!refs.has(id)) refs.set(id, makeDocRef(id));
  return refs.get(id)!;
}

const mockCollection = { doc: vi.fn((id: string) => refFor(id)) };
const mockDatabase = { collection: vi.fn(() => mockCollection) };

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { IntegrationSettingsRepository } = await import(
  "../../src/repositories/integration-settings.repository"
);

function snap(exists: boolean, data?: Record<string, unknown>) {
  return { exists, data: () => data };
}

describe("IntegrationSettingsRepository", () => {
  beforeEach(() => {
    refs.clear();
    vi.clearAllMocks();
  });

  describe("getEnvironment", () => {
    it("returns an empty object when the integration was never configured", async () => {
      refFor("asaas").get.mockResolvedValueOnce(snap(false));
      expect(await IntegrationSettingsRepository.getEnvironment("asaas")).toEqual(
        {},
      );
    });

    it("maps environment and converts updatedAt to millis", async () => {
      refFor("asaas").get.mockResolvedValueOnce(
        snap(true, {
          environment: "production",
          updatedAt: { toMillis: () => 1700000000000 },
        }),
      );
      expect(
        await IntegrationSettingsRepository.getEnvironment("asaas"),
      ).toEqual({ environment: "production", updatedAt: 1700000000000 });
    });

    it("leaves updatedAt undefined when the doc has no timestamp", async () => {
      refFor("asaas").get.mockResolvedValueOnce(
        snap(true, { environment: "sandbox" }),
      );
      const result = await IntegrationSettingsRepository.getEnvironment("asaas");
      expect(result.environment).toBe("sandbox");
      expect(result.updatedAt).toBeUndefined();
    });

    it("reads the doc named after the integration id", async () => {
      refFor("other").get.mockResolvedValueOnce(snap(false));
      await IntegrationSettingsRepository.getEnvironment("other");
      expect(mockCollection.doc).toHaveBeenCalledWith("other");
    });
  });

  describe("saveEnvironment", () => {
    it("merges the environment with a server timestamp", async () => {
      const ref = refFor("asaas");
      ref.get.mockResolvedValue(snap(true, { environment: "sandbox" }));

      await IntegrationSettingsRepository.saveEnvironment("asaas", "sandbox");

      expect(ref.set).toHaveBeenCalledWith(
        expect.objectContaining({
          environment: "sandbox",
          updatedAt: expect.anything(),
        }),
        { merge: true },
      );
    });

    it("returns a fresh read after saving", async () => {
      const ref = refFor("asaas");
      ref.get.mockResolvedValue(
        snap(true, {
          environment: "production",
          updatedAt: { toMillis: () => 42 },
        }),
      );

      const result = await IntegrationSettingsRepository.saveEnvironment(
        "asaas",
        "production",
      );

      expect(result).toEqual({ environment: "production", updatedAt: 42 });
    });

    it("keeps each integration id on its own document", async () => {
      refFor("asaas").get.mockResolvedValue(snap(true, { environment: "sandbox" }));
      refFor("meta").get.mockResolvedValue(snap(true, { environment: "production" }));

      await IntegrationSettingsRepository.saveEnvironment("asaas", "sandbox");
      await IntegrationSettingsRepository.saveEnvironment("meta", "production");

      expect(refFor("asaas").set).toHaveBeenCalledTimes(1);
      expect(refFor("meta").set).toHaveBeenCalledTimes(1);
    });
  });
});
