import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/review.repository", () => ({
  ReviewRepository: { listPage: vi.fn() },
}));

import { listReviewsPageHandler } from "../../src/handlers/listReviewsPage";
import { ReviewRepository } from "../../src/repositories/review.repository";
import { requireAccess } from "functions-shared";

function makeReq(data: unknown = {}) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("listReviewsPageHandler", () => {
  beforeEach(() => {
    vi.mocked(ReviewRepository.listPage).mockResolvedValue({
      items: [{ reviewId: "review-1" }],
      nextCursor: null,
    } as any);
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(listReviewsPageHandler(makeReq())).rejects.toMatchObject({
      code: "permission-denied",
    });
  });

  it("defaults limit to 30 and forwards cursor", async () => {
    const result = await listReviewsPageHandler(makeReq({ cursor: "abc" }));

    expect(ReviewRepository.listPage).toHaveBeenCalledWith({
      cursor: "abc",
      limit: 30,
    });
    expect(result).toEqual({ items: [{ reviewId: "review-1" }], nextCursor: null });
  });
});
