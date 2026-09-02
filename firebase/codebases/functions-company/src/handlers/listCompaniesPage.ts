import { z } from "zod";
import { HttpsError } from "firebase-functions/https";
import { logger } from "firebase-functions";

import {
  onCallHandler,
  CompanyRepository,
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
      stage: z.enum(["todos", "inativos"]).nullish(),
    })
    .nullish(),
});

/**
 * Página paginada de empresas para a tela de gestão de Companies (infinite
 * scroll). Aditivo a `listCompaniesHandler`, que continua sem paginação —
 * é usado como lookup de conjunto completo por diversas outras telas
 * (filtro de workspace, seletores em financeiro/library, etc).
 * Auth: `requireAccess` — minAccessLevel "admin".
 * Schema: inline `z.object({ cursor?, limit, filters?: { search?, stage? } })`.
 */
export const listCompaniesPageHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);

  const { success, data } = schema.safeParse(req.data ?? {});
  if (!success) {
    throw new HttpsError("invalid-argument", "Parâmetros inválidos!");
  }

  const result = await CompanyRepository.listPage({
    ...data,
    filters: normalizeNullishFilters(data.filters),
  });
  logger.info("listCompaniesPage: retornando N itens", {
    count: result.items.length,
    hasNextPage: result.nextCursor !== null,
  });
  return result;
});
