import { z } from "zod";
import { HttpsError } from "firebase-functions/https";
import { logger } from "firebase-functions";

import { onCallHandler, requireAccess } from "functions-shared";
import { ReviewRepository } from "../repositories/review.repository";

const ACCESS = {
  minAccessLevel: "admin" as const,
  permissions: ["manage-reviews" as const],
};

const schema = z.object({
  cursor: z.string().nullish(),
  limit: z.number().int().min(1).max(100).default(30),
});

/**
 * Página paginada de avaliações (infinite scroll). Aditivo a
 * `listReviewsHandler`. Sem filtros — a aba "esta semana"/"histórico" é
 * aplicada no cliente sobre o array já paginado.
 * Auth: `requireAccess` — minAccessLevel "admin", permission "manage-reviews".
 * Schema: inline `z.object({ cursor?, limit })`.
 */
export const listReviewsPageHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);

  const { success, data } = schema.safeParse(req.data ?? {});
  if (!success) {
    throw new HttpsError("invalid-argument", "Parâmetros inválidos!");
  }

  const result = await ReviewRepository.listPage(data);
  logger.info("listReviewsPage: retornando N itens", {
    count: result.items.length,
    hasNextPage: result.nextCursor !== null,
  });
  return result;
});
