import { logger } from "firebase-functions";
import { HttpsError } from "firebase-functions/https";
import { z } from "zod";

import { onCallHandler, requireAccess } from "functions-shared";
import { FinanceSettingsRepository } from "../repositories/finance-settings.repository";

const ACCESS = {
  minAccessLevel: "admin" as const,
  permissions: ["manage-finance" as const],
};

const schema = z.object({
  percentage: z
    .number()
    .positive("Percentual deve ser maior que zero")
    .max(100, "Percentual não pode passar de 100"),
  accountId: z.string().min(1, "Conta obrigatória"),
  dueDay: z.number().int().min(1).max(31),
});

/**
 * Salva as configurações de pró-labore.
 * Auth: requireAccess(req, {minAccessLevel:"admin", permissions:["manage-finance"]}).
 * Schema: inline z.object({percentage, accountId, dueDay}).
 */
export const saveProLaboreSettingsHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);

  const { success, data, error } = schema.safeParse(req.data);
  if (!success) {
    throw new HttpsError(
      "invalid-argument",
      error.issues.map((i) => i.message).join(", "),
    );
  }

  logger.info("saveProLaboreSettings", { percentage: data.percentage });

  return FinanceSettingsRepository.saveProLabore(data);
});
