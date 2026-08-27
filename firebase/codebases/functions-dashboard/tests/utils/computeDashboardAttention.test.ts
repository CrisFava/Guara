import { describe, expect, it } from "vitest";

import { computeDashboardAttention } from "../../src/utils/computeDashboardAttention.util";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("computeDashboardAttention", () => {
  it("counts tasks due today or earlier that are unassigned or assigned to the caller, excluding approved ones", () => {
    const now = Date.parse("2026-08-27T12:00:00Z");
    const todayEnd = new Date(now);
    todayEnd.setHours(0, 0, 0, 0);
    const todayEndMs = todayEnd.getTime() + DAY_MS;

    const result = computeDashboardAttention(
      [
        { companyId: "c1", status: "todo", dueDateMs: todayEndMs - 1, assignedTo: [], activityMs: 0 },
        { companyId: "c1", status: "todo", dueDateMs: todayEndMs - 1, assignedTo: ["other-uid"], activityMs: 0 },
        { companyId: "c1", status: "todo", dueDateMs: todayEndMs - 1, assignedTo: ["me"], activityMs: 0 },
        { companyId: "c1", status: "entregue", dueDateMs: todayEndMs - 1, assignedTo: ["me"], activityMs: 0 },
        { companyId: "c1", status: "todo", dueDateMs: todayEndMs + DAY_MS, assignedTo: ["me"], activityMs: 0 },
      ],
      [],
      "me",
      7,
      now,
    );

    expect(result.taskCount).toBe(2);
  });

  it("flags operational companies whose last activity is older than the threshold, sorted oldest first", () => {
    const now = Date.parse("2026-08-27T12:00:00Z");

    const result = computeDashboardAttention(
      [
        { companyId: "stale-1", status: "todo", dueDateMs: 0, assignedTo: [], activityMs: now - 20 * DAY_MS },
        { companyId: "fresh", status: "todo", dueDateMs: 0, assignedTo: [], activityMs: now - 1 * DAY_MS },
      ],
      [
        { companyId: "stale-1", displayName: "Stale One", companyStage: "operacional", createdAtMs: now - 100 * DAY_MS },
        { companyId: "stale-2", displayName: "Stale Two", companyStage: "operacional", createdAtMs: now - 10 * DAY_MS },
        { companyId: "fresh", displayName: "Fresh Co", companyStage: "operacional", createdAtMs: now - 100 * DAY_MS },
        { companyId: "not-operational", displayName: "Inactive Co", companyStage: "inativo", createdAtMs: now - 100 * DAY_MS },
      ],
      "me",
      7,
      now,
    );

    expect(result.staleCompanies.map((c) => c.companyId)).toEqual([
      "stale-1",
      "stale-2",
    ]);
  });

  it("uses the company's createdAt as its last activity when it has no tasks", () => {
    const now = Date.parse("2026-08-27T12:00:00Z");

    const result = computeDashboardAttention(
      [],
      [
        {
          companyId: "no-tasks",
          displayName: "No Tasks Co",
          companyStage: "operacional",
          createdAtMs: now - 30 * DAY_MS,
        },
      ],
      "me",
      7,
      now,
    );

    expect(result.staleCompanies).toEqual([
      { companyId: "no-tasks", displayName: "No Tasks Co" },
    ]);
  });
});
