import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

import { listCompaniesPageHandler } from "../../src/handlers/listCompaniesPage";
import { CompanyRepository, requireAccess } from "functions-shared";

function makeReq(data: unknown = {}) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("listCompaniesPageHandler", () => {
  beforeEach(() => {
    vi.mocked(CompanyRepository.listPage).mockResolvedValue({
      items: [{ companyId: "company-1" }],
      nextCursor: null,
    } as any);
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(
      listCompaniesPageHandler(makeReq({ limit: 30 })),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("rejects invalid params", async () => {
    await expect(
      listCompaniesPageHandler(makeReq({ limit: 0 })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("defaults limit to 30 and forwards cursor/filters", async () => {
    const result = await listCompaniesPageHandler(
      makeReq({ cursor: "abc", filters: { search: "acme", stage: "inativos" } }),
    );

    expect(CompanyRepository.listPage).toHaveBeenCalledWith({
      cursor: "abc",
      limit: 30,
      filters: { search: "acme", stage: "inativos" },
    });
    expect(result).toEqual({
      items: [{ companyId: "company-1" }],
      nextCursor: null,
    });
  });
});
