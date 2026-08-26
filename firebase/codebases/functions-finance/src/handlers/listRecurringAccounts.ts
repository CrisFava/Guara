import { onCallHandler, requireAccess } from "functions-shared";
import { RecurringAccountRepository } from "../repositories/recurring-account.repository";

const ACCESS = {
  minAccessLevel: "admin" as const,
  permissions: ["manage-finance" as const],
};

/**
 * Lista todo cadastro de conta recorrente.
 * Auth: requireAccess(req, {minAccessLevel:"admin", permissions:["manage-finance"]}).
 * Schema: none.
 */
export const listRecurringAccountsHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);
  return RecurringAccountRepository.listAll();
});
