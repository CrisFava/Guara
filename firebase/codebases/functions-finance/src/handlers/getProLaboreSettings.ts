import { onCallHandler, requireAccess } from "functions-shared";
import { FinanceSettingsRepository } from "../repositories/finance-settings.repository";

const ACCESS = {
  minAccessLevel: "admin" as const,
  permissions: ["manage-finance" as const],
};

/**
 * Retorna as configurações de pró-labore (percentual sobre o lucro, conta, dia de vencimento).
 * Auth: requireAccess(req, {minAccessLevel:"admin", permissions:["manage-finance"]}).
 * Schema: none.
 */
export const getProLaboreSettingsHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);
  return FinanceSettingsRepository.getProLabore();
});
