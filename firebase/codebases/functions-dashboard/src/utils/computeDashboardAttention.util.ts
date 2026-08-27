import { APPROVED_COLUMN_ID } from "functions-shared";

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export interface TaskActivityInput {
  companyId: string;
  status: string;
  dueDateMs: number;
  assignedTo: string[];
  activityMs: number;
}

export interface CompanyActivityInput {
  companyId: string;
  displayName: string;
  companyStage: string;
  createdAtMs: number;
}

export interface StaleCompanySummary {
  companyId: string;
  displayName: string;
}

export interface DashboardAttentionResult {
  taskCount: number;
  staleCompanies: StaleCompanySummary[];
}

/**
 * Mirrors the filtering/sorting the admin dashboard used to do client-side
 * over full companies+tasks lists (frontend/admin/src/utils/dashboard-insights.util.ts)
 * — moved server-side so the client only ever receives this small summary.
 */
export function computeDashboardAttention(
  tasks: TaskActivityInput[],
  companies: CompanyActivityInput[],
  uid: string,
  thresholdDays = 7,
  now = Date.now(),
): DashboardAttentionResult {
  const todayEnd = startOfDay(now) + DAY_MS;

  const taskCount = tasks.filter(
    (t) =>
      (t.assignedTo.length === 0 || t.assignedTo.includes(uid)) &&
      t.status !== APPROVED_COLUMN_ID &&
      t.dueDateMs < todayEnd,
  ).length;

  const lastActivityByCompany = new Map<string, number>();
  for (const t of tasks) {
    const current = lastActivityByCompany.get(t.companyId) ?? 0;
    if (t.activityMs > current) {
      lastActivityByCompany.set(t.companyId, t.activityMs);
    }
  }

  const thresholdMs = thresholdDays * DAY_MS;

  const staleCompanies = companies
    .filter((c) => c.companyStage === "operacional")
    .map((c) => ({
      companyId: c.companyId,
      displayName: c.displayName,
      lastActivityAt: Math.max(
        c.createdAtMs,
        lastActivityByCompany.get(c.companyId) ?? 0,
      ),
    }))
    .filter((c) => now - c.lastActivityAt > thresholdMs)
    .sort((a, b) => a.lastActivityAt - b.lastActivityAt)
    .map(({ companyId, displayName }) => ({ companyId, displayName }));

  return { taskCount, staleCompanies };
}
