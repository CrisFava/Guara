import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/guide.repository", () => ({
  GuideRepository: { listPage: vi.fn() },
}));

import { listGuidesPageHandler } from "../../src/handlers/listGuidesPage";
import { GuideRepository } from "../../src/repositories/guide.repository";
import { requireAccess } from "functions-shared";

function makeReq(data: unknown = {}) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("listGuidesPageHandler", () => {
  beforeEach(() => {
    vi.mocked(GuideRepository.listPage).mockResolvedValue({
      items: [{ guideId: "guide-1" }],
      nextCursor: null,
    } as any);
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(listGuidesPageHandler(makeReq())).rejects.toMatchObject({
      code: "permission-denied",
    });
  });

  it("defaults limit to 30 and forwards cursor/filters", async () => {
    const result = await listGuidesPageHandler(
      makeReq({ cursor: "abc", filters: { search: "reels" } }),
    );

    expect(GuideRepository.listPage).toHaveBeenCalledWith({
      cursor: "abc",
      limit: 30,
      filters: { search: "reels" },
    });
    expect(result).toEqual({ items: [{ guideId: "guide-1" }], nextCursor: null });
  });
});
