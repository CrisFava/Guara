import { z } from "zod";
import { HttpsError } from "firebase-functions/https";
import { logger } from "firebase-functions";

import {
  onCallHandler,
  requireAccess,
  normalizeNullishFilters,
} from "functions-shared";
import { TransactionRepository } from "../repositories/transaction.repository";
import { FINANCE_CATEGORY_TYPES } from "../types/category.type";
import { TRANSACTION_TYPES } from "../types/transaction.document";

const ACCESS = {
  minAccessLevel: "admin" as const,
  permissions: ["manage-finance" as const],
};

const schema = z.object({
  cursor: z.string().nullish(),
  limit: z.number().int().min(1).max(100).default(30),
  filters: z
    .object({
      type: z.enum(TRANSACTION_TYPES).nullish(),
      category: z.enum(FINANCE_CATEGORY_TYPES).nullish(),
      status: z.enum(["previsto", "realizado", "atrasado"]).nullish(),
      periodStart: z.number().nullish(),
      periodEnd: z.number().nullish(),
      search: z.string().nullish(),
    })
    .nullish(),
});

/**
 * Página paginada de lançamentos para a aba "Lançamentos"/Pró-labore
 * (infinite scroll). Não é usada por Contas a Pagar/Receber — essa visão
 * mantém `listTransactionsHandler` (fetch completo), já que "atrasado
 * sempre aparece independente do período" é uma união de predicados que
 * não paginamos aqui.
 * Auth: requireAccess(req, {minAccessLevel:"admin", permissions:["manage-finance"]}).
 * Schema: inline `z.object({ cursor?, limit, filters?: {...} })`.
 */
export const listTransactionsPageHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);

  const { success, data } = schema.safeParse(req.data ?? {});
  if (!success) {
    throw new HttpsError("invalid-argument", "Parâmetros inválidos!");
  }

  const result = await TransactionRepository.listPage({
    ...data,
    filters: normalizeNullishFilters(data.filters),
  });
  logger.info("listTransactionsPage: retornando N itens", {
    count: result.items.length,
    hasNextPage: result.nextCursor !== null,
  });
  return result;
});
