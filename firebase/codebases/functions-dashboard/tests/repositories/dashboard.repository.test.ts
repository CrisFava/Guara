import { beforeEach, describe, expect, it, vi } from "vitest";
import { Timestamp } from "firebase-admin/firestore";

function makeCollection() {
  const get = vi.fn(async () => ({ docs: [] as any[] }));
  const select = vi.fn(() => ({ get }));
  return { select, get };
}

const tasksCol = makeCollection();
const companiesCol = makeCollection();

const mockDatabase = {
  collection: vi.fn((name: string) => {
    if (name === "tasks") return tasksCol;
    if (name === "companies") return companiesCol;
    throw new Error(`unexpected collection: ${name}`);
  }),
};

vi.mock("functions-shared", () => ({ database: mockDatabase }));

const { DashboardRepository } = await import(
  "../../src/repositories/dashboard.repository"
);

describe("DashboardRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tasksCol.get.mockResolvedValue({ docs: [] });
    companiesCol.get.mockResolvedValue({ docs: [] });
  });

  describe("listTaskActivityRows", () => {
    it("projects only the fields the dashboard needs", async () => {
      await DashboardRepository.listTaskActivityRows();
      expect(tasksCol.select).toHaveBeenCalledWith(
        "companyId",
        "status",
        "dueDate",
        "assignedTo",
        "createdAt",
        "updatedAt",
      );
    });

    it("returns each task row as stored", async () => {
      const dueDate = Timestamp.fromMillis(Date.UTC(2026, 0, 15));
      tasksCol.get.mockResolvedValueOnce({
        docs: [
          {
            data: () => ({
              companyId: "c1",
              status: "doing",
              dueDate,
              assignedTo: ["u1"],
            }),
          },
        ],
      });

      const rows = await DashboardRepository.listTaskActivityRows();

      expect(rows).toEqual([
        { companyId: "c1", status: "doing", dueDate, assignedTo: ["u1"] },
      ]);
    });

    it("returns an empty array when there are no tasks", async () => {
      tasksCol.get.mockResolvedValueOnce({ docs: [] });
      expect(await DashboardRepository.listTaskActivityRows()).toEqual([]);
    });
  });

  describe("listCompanyActivityRows", () => {
    it("projects only the fields the dashboard needs", async () => {
      await DashboardRepository.listCompanyActivityRows();
      expect(companiesCol.select).toHaveBeenCalledWith(
        "displayName",
        "companyStage",
        "createdAt",
      );
    });

    it("maps the doc id into companyId", async () => {
      const createdAt = Timestamp.fromMillis(Date.UTC(2026, 0, 1));
      companiesCol.get.mockResolvedValueOnce({
        docs: [
          {
            id: "company-1",
            data: () => ({
              displayName: "Empresa X",
              companyStage: "active",
              createdAt,
            }),
          },
        ],
      });

      const rows = await DashboardRepository.listCompanyActivityRows();

      expect(rows).toEqual([
        {
          companyId: "company-1",
          displayName: "Empresa X",
          companyStage: "active",
          createdAt,
        },
      ]);
    });

    it("leaves createdAt undefined for companies that don't have it", async () => {
      companiesCol.get.mockResolvedValueOnce({
        docs: [
          {
            id: "company-2",
            data: () => ({ displayName: "Y", companyStage: "inactive" }),
          },
        ],
      });

      const rows = await DashboardRepository.listCompanyActivityRows();

      expect(rows[0].createdAt).toBeUndefined();
    });

    it("returns an empty array when there are no companies", async () => {
      companiesCol.get.mockResolvedValueOnce({ docs: [] });
      expect(await DashboardRepository.listCompanyActivityRows()).toEqual([]);
    });
  });
});
