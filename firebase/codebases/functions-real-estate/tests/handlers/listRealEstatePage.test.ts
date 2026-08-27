import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

vi.mock("../../src/repositories/real-estate.repository", () => ({
  RealEstateRepository: { listPage: vi.fn() },
}));

import { listRealEstatePageHandler } from "../../src/handlers/listRealEstatePage";
import { RealEstateRepository } from "../../src/repositories/real-estate.repository";
import { requireCompanyAccess } from "functions-shared";

function makeReq(data: unknown) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("listRealEstatePageHandler", () => {
  beforeEach(() => {
    vi.mocked(RealEstateRepository.listPage).mockResolvedValue({
      items: [{ realEstateId: "re-1" }],
      nextCursor: null,
    } as any);
  });

  it("rejects missing companyId with invalid-argument", async () => {
    await expect(
      listRealEstatePageHandler(makeReq({})),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("propagates permission errors", async () => {
    vi.mocked(requireCompanyAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(
      listRealEstatePageHandler(makeReq({ companyId: "company-1" })),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("defaults limit to 30 and forwards cursor/filters", async () => {
    const result = await listRealEstatePageHandler(
      makeReq({
        companyId: "company-1",
        cursor: "abc",
        filters: { search: "i-001" },
      }),
    );

    expect(RealEstateRepository.listPage).toHaveBeenCalledWith("company-1", {
      companyId: "company-1",
      cursor: "abc",
      limit: 30,
      filters: { search: "i-001" },
    });
    expect(result).toEqual({ items: [{ realEstateId: "re-1" }], nextCursor: null });
  });
});
