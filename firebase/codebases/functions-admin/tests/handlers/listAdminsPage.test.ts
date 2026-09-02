import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpsError } from "firebase-functions/https";

import { listAdminsPageHandler } from "../../src/handlers/listAdminsPage";
import { AdminRepository, requireAccess } from "functions-shared";

function makeReq(data: unknown = {}) {
  return { data, auth: { uid: "u1", token: {} } } as any;
}

describe("listAdminsPageHandler", () => {
  beforeEach(() => {
    vi.mocked(AdminRepository.listPage).mockResolvedValue({
      items: [{ uid: "admin-1" }],
      nextCursor: null,
    } as any);
  });

  it("propagates permission errors from requireAccess", async () => {
    vi.mocked(requireAccess).mockImplementationOnce(() => {
      throw new HttpsError("permission-denied", "sem acesso");
    });
    await expect(
      listAdminsPageHandler(makeReq({ limit: 30 })),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("rejects invalid params", async () => {
    await expect(
      listAdminsPageHandler(makeReq({ limit: 0 })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("defaults limit to 30 and forwards cursor/filters", async () => {
    const result = await listAdminsPageHandler(
      makeReq({ cursor: "abc", filters: { search: "acme" } }),
    );

    expect(AdminRepository.listPage).toHaveBeenCalledWith({
      cursor: "abc",
      limit: 30,
      filters: { search: "acme" },
    });
    expect(result).toEqual({
      items: [{ uid: "admin-1" }],
      nextCursor: null,
    });
  });
});
