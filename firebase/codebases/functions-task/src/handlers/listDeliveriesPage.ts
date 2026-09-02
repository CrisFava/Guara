import { z } from "zod";
import { HttpsError } from "firebase-functions/https";
import { logger } from "firebase-functions";

import {
  onCallHandler,
  requireAccess,
  normalizeNullishFilters,
} from "functions-shared";
import { TaskRepository } from "../repositories/task.repository";

const ACCESS = { minAccessLevel: "admin" as const };

const schema = z.object({
  cursor: z.string().nullish(),
  limit: z.number().int().min(1).max(100).default(30),
  filters: z
    .object({
      companyIds: z.array(z.string().min(1)).max(30).nullish(),
    })
    .nullish(),
});

/**
 * Página paginada de "Entregas" (workspace/history) — tarefas aprovadas,
 * opcionalmente restritas ao filtro de empresas do workspace. Não existia
 * endpoint dedicado antes: a tela usava `listTasksHandler` (fetch completo
 * de toda tarefa) e filtrava em memória.
 * Auth: `requireAccess(req, {minAccessLevel:"admin"})`.
 * Schema: inline `z.object({ cursor?, limit, filters?: { companyIds? } })`.
 */
export const listDeliveriesPageHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);

  const { success, data } = schema.safeParse(req.data ?? {});
  if (!success) {
    throw new HttpsError("invalid-argument", "Parâmetros inválidos!");
  }

  const result = await TaskRepository.listDeliveriesPage({
    ...data,
    filters: normalizeNullishFilters(data.filters),
  });
  logger.info("listDeliveriesPage: retornando N itens", {
    count: result.items.length,
    hasNextPage: result.nextCursor !== null,
  });
  return result;
});
