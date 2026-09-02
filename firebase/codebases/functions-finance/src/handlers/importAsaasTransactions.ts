import { HttpsError } from "firebase-functions/https";
import { z } from "zod";

import { onCallHandler, requireAccess } from "functions-shared";
import { importAsaasFinancialTransactions } from "../services/asaas-import.service";

const ACCESS = {
  minAccessLevel: "admin" as const,
  permissions: ["manage-finance" as const],
};

const schema = z.object({
  startDate: z.number().optional(),
  finishDate: z.number().optional(),
});

/**
 * Importa manualmente as entradas do extrato Asaas — mesma lógica usada pelo scheduler horário.
 * Sem `startDate`/`finishDate`, importa os últimos 90 dias (ver `DEFAULT_BACKFILL_DAYS`).
 * Auth: requireAccess(req, {minAccessLevel:"admin", permissions:["manage-finance"]}).
 * Schema: inline z.object({startDate?, finishDate?}).
 */
export const importAsaasTransactionsHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);

  const { success, data, error } = schema.safeParse(req.data ?? {});
  if (!success) {
    throw new HttpsError(
      "invalid-argument",
      error.issues.map((i) => i.message).join(", "),
    );
  }

  const range =
    data.startDate !== undefined && data.finishDate !== undefined
      ? { startDate: data.startDate, finishDate: data.finishDate }
      : undefined;

  return importAsaasFinancialTransactions(range);
});
