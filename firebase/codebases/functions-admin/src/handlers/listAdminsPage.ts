import { z } from "zod";
import { HttpsError } from "firebase-functions/https";
import { logger } from "firebase-functions";

import {
  onCallHandler,
  AdminRepository,
  requireAccess,
  normalizeNullishFilters,
} from "functions-shared";

const ACCESS = {
  minAccessLevel: "admin" as const,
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
 * Página paginada de administradores para a tela de Team (infinite scroll).
 * Aditivo a `listAdminsHandler`, que continua sem paginação — é usado como
 * lookup de conjunto completo por diversas outras telas (seletor de
 * responsável, filtro de workspace etc).
 * Auth: `requireAccess` — minAccessLevel "admin".
 * Schema: inline `z.object({ cursor?, limit, filters?: { search? } })`.
 */
export const listAdminsPageHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);

  const { success, data } = schema.safeParse(req.data ?? {});
  if (!success) {
    throw new HttpsError("invalid-argument", "Parâmetros inválidos!");
  }

  const result = await AdminRepository.listPage({
    ...data,
    filters: normalizeNullishFilters(data.filters),
  });
  logger.info("listAdminsPage: retornando N itens", {
    count: result.items.length,
    hasNextPage: result.nextCursor !== null,
  });
  return result;
});
