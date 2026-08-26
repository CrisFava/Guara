import { onCallHandler, requireAccess } from "functions-shared";
import { FinanceSettingsRepository } from "../repositories/finance-settings.repository";

const ACCESS = {
  minAccessLevel: "admin" as const,
  permissions: ["manage-settings" as const],
};

/**
 * Retorna as configurações gerais (hoje só a conta padrão de Contas a Receber geradas por contrato).
 * Auth: requireAccess(req, {minAccessLevel:"admin", permissions:["manage-settings"]}).
 * Schema: none.
 */
export const getFinanceSettingsHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);
  return FinanceSettingsRepository.getGeneral();
});
