import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/task.repository", () => ({
  TaskRepository: { listDeliveriesPage: vi.fn() },
}));

import { listDeliveriesPageHandler } from "../../src/handlers/listDeliveriesPage";
import { TaskRepository } from "../../src/repositories/task.repository";
import { requireAccess } from "functions-shared";

function makeReq(data: unknown = {}) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("listDeliveriesPageHandler", () => {
  beforeEach(() => {
    vi.mocked(TaskRepository.listDeliveriesPage).mockResolvedValue({
      items: [{ taskId: "task-1" }],
      nextCursor: null,
    } as any);
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(
      listDeliveriesPageHandler(makeReq()),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("rejects more than 30 companyIds", async () => {
    const companyIds = Array.from({ length: 31 }, (_, i) => `c${i}`);
    await expect(
      listDeliveriesPageHandler(makeReq({ filters: { companyIds } })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("defaults limit to 30 and forwards cursor/filters", async () => {
    const result = await listDeliveriesPageHandler(
      makeReq({ cursor: "abc", filters: { companyIds: ["c1", "c2"] } }),
    );

    expect(TaskRepository.listDeliveriesPage).toHaveBeenCalledWith({
      cursor: "abc",
      limit: 30,
      filters: { companyIds: ["c1", "c2"] },
    });
    expect(result).toEqual({ items: [{ taskId: "task-1" }], nextCursor: null });
  });
});
