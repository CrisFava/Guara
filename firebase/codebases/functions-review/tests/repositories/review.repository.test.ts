import { beforeEach, describe, expect, it, vi } from "vitest";
import { Timestamp } from "firebase-admin/firestore";

function makeDocRef(id: string) {
  return {
    id,
    get: vi.fn(),
    delete: vi.fn().mockResolvedValue(undefined),
  };
}

function makeCollection() {
  const refs = new Map<string, ReturnType<typeof makeDocRef>>();
  const queryGet = vi.fn(async () => ({ docs: [] as any[] }));
  const query: any = {
    orderBy: vi.fn(() => query),
    startAfter: vi.fn(() => query),
    limit: vi.fn(() => query),
    get: queryGet,
  };
  return {
    add: vi.fn().mockResolvedValue({ id: "review-new" }),
    doc: vi.fn((id: string) => {
      if (!refs.has(id)) refs.set(id, makeDocRef(id));
      return refs.get(id)!;
    }),
    orderBy: vi.fn(() => query),
    query,
    queryGet,
    refFor(id: string) {
      if (!refs.has(id)) refs.set(id, makeDocRef(id));
      return refs.get(id)!;
    },
    reset() {
      refs.clear();
      queryGet.mockResolvedValue({ docs: [] });
    },
  };
}

const reviewsCol = makeCollection();
const companiesCol = makeCollection();
const companyUsersCol = makeCollection();

const mockGetAll = vi.fn(async () => [] as any[]);
const mockDatabase = {
  collection: vi.fn((name: string) => {
    if (name === "reviews") return reviewsCol;
    if (name === "companies") return companiesCol;
    if (name === "company_users") return companyUsersCol;
    throw new Error(`unexpected collection: ${name}`);
  }),
  getAll: mockGetAll,
};

vi.mock("functions-shared", async () => {
  const pagination = await import(
    "../../../functions-shared/src/utils/pagination.util"
  );
  return { database: mockDatabase, ...pagination };
});

const { ReviewRepository } = await import(
  "../../src/repositories/review.repository"
);

function reviewDoc(id: string, data: Record<string, unknown>) {
  return {
    id,
    data: () => ({
      companyId: "company-1",
      submittedByUid: "u1",
      anonymous: false,
      stars: 5,
      comment: "ótimo",
      createdAt: Timestamp.fromMillis(Date.UTC(2026, 0, 1)),
      ...data,
    }),
  };
}

function nameSnap(id: string, data: Record<string, unknown> | undefined) {
  return { id, exists: data !== undefined, data: () => data };
}

describe("ReviewRepository", () => {
  beforeEach(() => {
    reviewsCol.reset();
    companiesCol.reset();
    companyUsersCol.reset();
    vi.clearAllMocks();
    mockGetAll.mockResolvedValue([]);
  });

  describe("submit", () => {
    it("stores companyId, submitter uid and a createdAt stamp", async () => {
      await ReviewRepository.submit("u1", "company-1", {
        stars: 4,
        comment: "bom",
        anonymous: false,
      } as any);

      expect(reviewsCol.add).toHaveBeenCalledWith(
        expect.objectContaining({
          companyId: "company-1",
          submittedByUid: "u1",
          stars: 4,
          createdAt: expect.anything(),
        }),
      );
    });

    it("stores the submitter uid even for anonymous reviews", async () => {
      await ReviewRepository.submit("u1", "company-1", {
        stars: 1,
        comment: "ruim",
        anonymous: true,
      } as any);

      expect(reviewsCol.add).toHaveBeenCalledWith(
        expect.objectContaining({ submittedByUid: "u1", anonymous: true }),
      );
    });
  });

  describe("list", () => {
    it("returns an empty list when there are no reviews", async () => {
      reviewsCol.queryGet.mockResolvedValueOnce({ docs: [] });
      expect(await ReviewRepository.list()).toEqual([]);
    });

    it("resolves company and submitter names", async () => {
      reviewsCol.queryGet.mockResolvedValueOnce({
        docs: [reviewDoc("r1", {})],
      });
      mockGetAll
        .mockResolvedValueOnce([nameSnap("company-1", { displayName: "Empresa X" })])
        .mockResolvedValueOnce([nameSnap("u1", { name: "João" })]);

      const result = await ReviewRepository.list();

      expect(result[0]).toMatchObject({
        reviewId: "r1",
        companyName: "Empresa X",
        submitterName: "João",
      });
    });

    it("hides the submitter name on anonymous reviews", async () => {
      reviewsCol.queryGet.mockResolvedValueOnce({
        docs: [reviewDoc("r1", { anonymous: true })],
      });
      mockGetAll
        .mockResolvedValueOnce([nameSnap("company-1", { displayName: "Empresa X" })])
        .mockResolvedValueOnce([]);

      const result = await ReviewRepository.list();

      expect(result[0].submitterName).toBeUndefined();
    });

    it("falls back to placeholder names when the company or user was removed", async () => {
      reviewsCol.queryGet.mockResolvedValueOnce({
        docs: [reviewDoc("r1", {})],
      });
      mockGetAll.mockResolvedValue([]);

      const result = await ReviewRepository.list();

      expect(result[0]).toMatchObject({
        companyName: "Empresa removida",
        submitterName: "Usuário removido",
      });
    });

    it("deduplicates ids so each company/user is fetched once", async () => {
      reviewsCol.queryGet.mockResolvedValueOnce({
        docs: [reviewDoc("r1", {}), reviewDoc("r2", {}), reviewDoc("r3", {})],
      });
      mockGetAll.mockResolvedValue([]);

      await ReviewRepository.list();

      expect(companiesCol.doc).toHaveBeenCalledTimes(1);
      expect(companyUsersCol.doc).toHaveBeenCalledTimes(1);
    });

    it("orders reviews by createdAt descending", async () => {
      reviewsCol.queryGet.mockResolvedValueOnce({ docs: [] });
      await ReviewRepository.list();
      expect(reviewsCol.orderBy).toHaveBeenCalledWith("createdAt", "desc");
    });
  });

  describe("listPage", () => {
    it("returns an empty page with no cursor when there are no reviews", async () => {
      reviewsCol.queryGet.mockResolvedValueOnce({ docs: [] });
      const page = await ReviewRepository.listPage({ limit: 10 } as any);
      expect(page).toEqual({ items: [], nextCursor: null });
    });

    it("returns a nextCursor when more rows than the limit are available", async () => {
      reviewsCol.queryGet.mockResolvedValueOnce({
        docs: [reviewDoc("r1", {}), reviewDoc("r2", {}), reviewDoc("r3", {})],
      });
      mockGetAll.mockResolvedValue([]);

      const page = await ReviewRepository.listPage({ limit: 2 } as any);

      expect(page.items).toHaveLength(2);
      expect(page.nextCursor).toBeTruthy();
    });

    it("returns a null cursor on the last page", async () => {
      reviewsCol.queryGet.mockResolvedValueOnce({
        docs: [reviewDoc("r1", {})],
      });
      mockGetAll.mockResolvedValue([]);

      const page = await ReviewRepository.listPage({ limit: 10 } as any);

      expect(page.nextCursor).toBeNull();
    });

    it("clamps an oversized limit to 100", async () => {
      reviewsCol.queryGet.mockResolvedValueOnce({ docs: [] });
      await ReviewRepository.listPage({ limit: 5000 } as any);
      expect(reviewsCol.query.limit).toHaveBeenCalledWith(101);
    });

    it("resumes from a cursor with startAfter", async () => {
      reviewsCol.queryGet.mockResolvedValueOnce({ docs: [] });
      const cursor = Buffer.from(
        JSON.stringify([Date.UTC(2026, 0, 1), "r1"]),
        "utf8",
      ).toString("base64url");

      await ReviewRepository.listPage({ limit: 10, cursor } as any);

      expect(reviewsCol.query.startAfter).toHaveBeenCalled();
    });
  });

  describe("delete", () => {
    it("removes an existing review", async () => {
      const ref = reviewsCol.refFor("r1");
      ref.get.mockResolvedValueOnce({ exists: true });

      await ReviewRepository.delete("r1");

      expect(ref.delete).toHaveBeenCalledTimes(1);
    });

    it("throws not-found without deleting when the review is missing", async () => {
      const ref = reviewsCol.refFor("missing");
      ref.get.mockResolvedValueOnce({ exists: false });

      await expect(ReviewRepository.delete("missing")).rejects.toMatchObject({
        code: "not-found",
      });
      expect(ref.delete).not.toHaveBeenCalled();
    });
  });
});
