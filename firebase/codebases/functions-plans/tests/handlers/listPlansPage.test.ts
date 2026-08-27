import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/plan.repository", () => ({
  PlanRepository: { listPage: vi.fn() },
}));

import { listPlansPageHandler } from "../../src/handlers/listPlansPage";
import { PlanRepository } from "../../src/repositories/plan.repository";
import { requireAccess } from "functions-shared";

function makeReq(data: unknown = {}) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("listPlansPageHandler", () => {
  beforeEach(() => {
    vi.mocked(PlanRepository.listPage).mockResolvedValue({
      items: [{ planId: "plan-1" }],
      nextCursor: null,
    } as any);
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(
      listPlansPageHandler(makeReq({ limit: 30 })),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("rejects invalid params", async () => {
    await expect(
      listPlansPageHandler(makeReq({ limit: 0 })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("defaults limit to 30 and forwards cursor/filters", async () => {
    const result = await listPlansPageHandler(
      makeReq({ cursor: "abc", filters: { search: "start" } }),
    );

    expect(PlanRepository.listPage).toHaveBeenCalledWith({
      cursor: "abc",
      limit: 30,
      filters: { search: "start" },
    });
    expect(result).toEqual({
      items: [{ planId: "plan-1" }],
      nextCursor: null,
    });
  });
});
