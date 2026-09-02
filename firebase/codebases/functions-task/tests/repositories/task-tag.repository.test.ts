import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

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
const mockCollection: any = {
  doc: vi.fn((id?: string) => {
    const key = id ?? `auto-${autoId++}`;
    if (!refs.has(key)) refs.set(key, makeDocRef(key));
    return refs.get(key)!;
  }),
  get: vi.fn(async () => ({ empty: true, docs: [] as any[] })),
};
function refFor(id: string) {
  if (!refs.has(id)) refs.set(id, makeDocRef(id));
  return refs.get(id)!;
}

const mockAssertUniqueField = vi.fn(async () => undefined);
const mockDatabase = { collection: vi.fn(() => mockCollection) };

vi.mock("functions-shared", () => ({
  database: mockDatabase,
  assertUniqueField: mockAssertUniqueField,
}));

const { TaskTagRepository } = await import(
  "../../src/repositories/task-tag.repository"
);

describe("TaskTagRepository", () => {
  beforeEach(() => {
    refs.clear();
    autoId = 0;
    vi.clearAllMocks();
    mockAssertUniqueField.mockResolvedValue(undefined);
  });

  describe("listAll", () => {
    it("sorts tags by name", async () => {
      mockCollection.get.mockResolvedValueOnce({
        docs: [
          { id: "t2", data: () => ({ name: "Urgente", color: "#f00" }) },
          { id: "t1", data: () => ({ name: "Bug", color: "#0f0" }) },
        ],
      });
      const result = await TaskTagRepository.listAll();
      expect(result.map((t) => t.name)).toEqual(["Bug", "Urgente"]);
    });

    it("falls back to the default color when a tag has none", async () => {
      mockCollection.get.mockResolvedValueOnce({
        docs: [{ id: "t1", data: () => ({ name: "Sem cor" }) }],
      });
      const result = await TaskTagRepository.listAll();
      expect(result[0].color).toBe("#94a3b8");
    });

    it("returns an empty array when there are no tags", async () => {
      mockCollection.get.mockResolvedValueOnce({ docs: [] });
      expect(await TaskTagRepository.listAll()).toEqual([]);
    });
  });

  describe("save", () => {
    it("creates a tag and returns its generated id", async () => {
      const result = await TaskTagRepository.save({
        name: "Bug",
        color: "#f00",
      } as any);

      expect(refFor("auto-0").set).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Bug", color: "#f00" }),
      );
      expect(result).toEqual({ tagId: "auto-0", name: "Bug", color: "#f00" });
    });

    it("rejects a duplicate name before writing anything", async () => {
      mockAssertUniqueField.mockRejectedValueOnce(
        new HttpsError("already-exists", "Essa tag já existe."),
      );

      await expect(
        TaskTagRepository.save({ name: "Bug", color: "#f00" } as any),
      ).rejects.toMatchObject({ code: "already-exists" });
      expect(mockCollection.doc).not.toHaveBeenCalled();
    });

    it("checks name uniqueness against the task_tags collection", async () => {
      await TaskTagRepository.save({ name: "Bug", color: "#f00" } as any);
      expect(mockAssertUniqueField).toHaveBeenCalledWith(
        mockCollection,
        "name",
        "Bug",
        expect.objectContaining({ label: "Essa tag" }),
      );
    });
  });

  describe("delete", () => {
    it("removes an existing tag", async () => {
      const ref = refFor("tag-1");
      ref.get.mockResolvedValueOnce({ exists: true });

      await TaskTagRepository.delete("tag-1");

      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found without deleting when the tag is missing", async () => {
      const ref = refFor("missing");
      ref.get.mockResolvedValueOnce({ exists: false });

      await expect(TaskTagRepository.delete("missing")).rejects.toMatchObject({
        code: "not-found",
      });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });
});
