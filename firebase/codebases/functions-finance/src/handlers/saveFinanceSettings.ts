import { logger } from "firebase-functions";
import { HttpsError } from "firebase-functions/https";
import { z } from "zod";

import { onCallHandler, requireAccess } from "functions-shared";
import { FinanceSettingsRepository } from "../repositories/finance-settings.repository";

const ACCESS = {
  minAccessLevel: "admin" as const,
  permissions: ["manage-settings" as const],
};

const schema = z.object({
  defaultReceivableAccountId: z
    .string()
    .nullish()
    .transform((v) => v || undefined),
  defaultAsaasAccountId: z
    .string()
    .nullish()
    .transform((v) => v || undefined),
});

/**
 * Salva as configurações gerais do módulo financeiro.
 * Auth: requireAccess(req, {minAccessLevel:"admin", permissions:["manage-settings"]}).
 * Schema: inline z.object({defaultReceivableAccountId, defaultAsaasAccountId}).
 */
export const saveFinanceSettingsHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);

  const { success, data, error } = schema.safeParse(req.data);
  if (!success) {
    throw new HttpsError(
      "invalid-argument",
      error.issues.map((i) => i.message).join(", "),
    );
  }

  logger.info("saveFinanceSettings", {
    defaultReceivableAccountId: data.defaultReceivableAccountId,
    defaultAsaasAccountId: data.defaultAsaasAccountId,
  });

  return FinanceSettingsRepository.saveGeneral(data);
});
