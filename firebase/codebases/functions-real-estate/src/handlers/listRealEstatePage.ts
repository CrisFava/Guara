import { HttpsError } from "firebase-functions/https";
import { z } from "zod";

import {
  onCallHandler,
  requireCompanyAccess,
  normalizeNullishFilters,
} from "functions-shared";
import { RealEstateRepository } from "../repositories/real-estate.repository";

const schema = z.object({
  companyId: z.string().min(1),
  cursor: z.string().nullish(),
  limit: z.number().int().min(1).max(100).default(30),
  filters: z
    .object({
      search: z.string().nullish(),
    })
    .nullish(),
});

/**
 * Página paginada de imóveis (infinite scroll). Aditivo a
 * `listRealEstateHandler`, que continua servindo a tela de detalhe (lookup
 * de um item no cache da lista completa).
 * Auth: `requireCompanyAccess(req, companyId, "aos imóveis")`.
 * Schema: inline `z.object({ companyId, cursor?, limit, filters?: { search? } })`.
 */
export const listRealEstatePageHandler = onCallHandler(async (req) => {
  const { success, data } = schema.safeParse(req.data);
  if (!success) {
    throw new HttpsError("invalid-argument", "Parâmetros inválidos!");
  }

  const { companyId } = requireCompanyAccess(req, data.companyId, "aos imóveis");
  return RealEstateRepository.listPage(companyId, {
    ...data,
    filters: normalizeNullishFilters(data.filters),
  });
});
