import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/repositories/dashboard.repository", () => ({
  DashboardRepository: {
    listTaskActivityRows: vi.fn(),
    listCompanyActivityRows: vi.fn(),
  },
}));

import { getDashboardAttentionHandler } from "../../src/handlers/getDashboardAttention";
import { DashboardRepository } from "../../src/repositories/dashboard.repository";
import { requireAccess } from "functions-shared";

function makeReq() {
  return { data: {}, auth: { uid: "test-uid" } } as any;
}

describe("getDashboardAttentionHandler", () => {
  it("requires admin access", async () => {
    vi.mocked(DashboardRepository.listTaskActivityRows).mockResolvedValue([]);
    vi.mocked(DashboardRepository.listCompanyActivityRows).mockResolvedValue(
      [],
    );

    await getDashboardAttentionHandler(makeReq());

    expect(requireAccess).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ minAccessLevel: "admin" }),
    );
  });

  it("returns the aggregated summary for the authenticated caller", async () => {
    vi.mocked(DashboardRepository.listTaskActivityRows).mockResolvedValue([
      {
        companyId: "c1",
        status: "todo",
        dueDate: { toMillis: () => Date.now() - 1000 } as any,
        assignedTo: ["test-uid"],
      },
    ]);
    vi.mocked(DashboardRepository.listCompanyActivityRows).mockResolvedValue([
      {
        companyId: "c1",
        displayName: "Empresa Um",
        companyStage: "operacional",
        createdAt: {
          toMillis: () => Date.now() - 30 * 24 * 60 * 60 * 1000,
        } as any,
      },
    ]);

    const result = await getDashboardAttentionHandler(makeReq());

    expect(result).toEqual({
      taskCount: 1,
      staleCompanies: [{ companyId: "c1", displayName: "Empresa Um" }],
    });
  });
});
