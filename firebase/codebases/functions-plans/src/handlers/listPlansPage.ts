import { z } from "zod";
import { HttpsError } from "firebase-functions/https";
import { logger } from "firebase-functions";

import {
  onCallHandler,
  requireAccess,
  normalizeNullishFilters,
} from "functions-shared";
import { PlanRepository } from "../repositories/plan.repository";

const ACCESS = {
  minAccessLevel: "admin" as const,
  permissions: ["manage-plans" as const],
};

const schema = z.object({
  cursor: z.string().nullish(),
  limit: z.number().int().min(1).max(100).default(30),
  filters: z
    .object({
      search: z.string().nullish(),
    })
    .nullish(),
});

/**
 * Página paginada de planos (infinite scroll). Aditivo a `listPlansHandler`,
 * que continua servindo os demais consumidores.
 * Auth: `requireAccess` — minAccessLevel "admin", permission "manage-plans".
 * Schema: inline `z.object({ cursor?, limit, filters?: { search? } })`.
 */
export const listPlansPageHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);

  const { success, data } = schema.safeParse(req.data ?? {});
  if (!success) {
    throw new HttpsError("invalid-argument", "Parâmetros inválidos!");
  }

  const result = await PlanRepository.listPage({
    ...data,
    filters: normalizeNullishFilters(data.filters),
  });
  logger.info("listPlansPage: retornando N itens", {
    count: result.items.length,
    hasNextPage: result.nextCursor !== null,
  });
  return result;
});
