import { z } from "zod";
import { HttpsError } from "firebase-functions/https";
import { logger } from "firebase-functions";

import {
  onCallHandler,
  requireAccess,
  normalizeNullishFilters,
} from "functions-shared";
import { GuideRepository } from "../repositories/guide.repository";

const ACCESS = {
  minAccessLevel: "admin" as const,
  permissions: ["manage-library" as const],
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
 * Página paginada de guias (infinite scroll). Aditivo a `listGuidesHandler`,
 * que continua servindo a tela de detalhe (lookup no cache da lista completa).
 * Auth: `requireAccess` — minAccessLevel "admin", permission "manage-library".
 * Schema: inline `z.object({ cursor?, limit, filters?: { search? } })`.
 */
export const listGuidesPageHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);

  const { success, data } = schema.safeParse(req.data ?? {});
  if (!success) {
    throw new HttpsError("invalid-argument", "Parâmetros inválidos!");
  }

  const result = await GuideRepository.listPage({
    ...data,
    filters: normalizeNullishFilters(data.filters),
  });
  logger.info("listGuidesPage: retornando N itens", {
    count: result.items.length,
    hasNextPage: result.nextCursor !== null,
  });
  return result;
});
