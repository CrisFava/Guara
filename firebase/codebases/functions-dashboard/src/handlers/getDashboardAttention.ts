import { logger } from "firebase-functions";

import { onCallHandler, requireAccess } from "functions-shared";
import { DashboardRepository } from "../repositories/dashboard.repository";
import {
  computeDashboardAttention,
  type DashboardAttentionResult,
} from "../utils/computeDashboardAttention.util";

const ACCESS = { minAccessLevel: "admin" as const };

/**
 * Small summary for the admin dashboard's Attention widget (my tasks due/late
 * + stale companies) — computed server-side over a field-projected read of
 * `tasks`/`companies`, so the dashboard never has to pull the full lists
 * (that's what pre-warmed the Companies/Workspace pages' cache and made the
 * dashboard fire two independent fetches).
 * Auth: `requireAccess(req, {minAccessLevel:"admin"})`.
 * Schema: none.
 */
export const getDashboardAttentionHandler = onCallHandler(
  async (req): Promise<DashboardAttentionResult> => {
    const user = requireAccess(req, ACCESS);

    const [taskRows, companyRows] = await Promise.all([
      DashboardRepository.listTaskActivityRows(),
      DashboardRepository.listCompanyActivityRows(),
    ]);

    const tasks = taskRows.map((t) => ({
      companyId: t.companyId,
      status: t.status,
      dueDateMs: t.dueDate?.toMillis() ?? 0,
      assignedTo: t.assignedTo ?? [],
      activityMs: Math.max(
        t.createdAt?.toMillis() ?? 0,
        t.updatedAt?.toMillis() ?? 0,
      ),
    }));

    const companies = companyRows.map((c) => ({
      companyId: c.companyId,
      displayName: c.displayName,
      companyStage: c.companyStage,
      createdAtMs: c.createdAt?.toMillis() ?? 0,
    }));

    const result = computeDashboardAttention(tasks, companies, user.uid);
    logger.info("getDashboardAttention: retornando resumo", {
      taskCount: result.taskCount,
      staleCompanyCount: result.staleCompanies.length,
    });
    return result;
  },
);
