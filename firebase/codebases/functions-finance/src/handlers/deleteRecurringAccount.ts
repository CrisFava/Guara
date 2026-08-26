import { HttpsError } from "firebase-functions/https";
import { logger } from "firebase-functions";

import { onCallHandler, requireAccess } from "functions-shared";
import RecurringAccountSchema from "../data/recurring-account.schema";
import { RecurringAccountRepository } from "../repositories/recurring-account.repository";
import { reconcileGroupTransactions } from "../utils/reconcile-group.util";

const ACCESS = {
  minAccessLevel: "admin" as const,
  permissions: ["manage-finance" as const],
};

/**
 * Apaga um cadastro de conta recorrente e limpa suas transações `previsto` futuras
 * (mantém o histórico `realizado` intacto).
 * Auth: requireAccess(req, {minAccessLevel:"admin", permissions:["manage-finance"]}).
 * Schema: ../data/recurring-account.schema -> RecurringAccountSchema.deleteSchema.
 */
export const deleteRecurringAccountHandler = onCallHandler(async (req) => {
  const caller = requireAccess(req, ACCESS);

  const { success, data, error } =
    RecurringAccountSchema.deleteSchema.safeParse(req.data);
  if (!success) {
    throw new HttpsError(
      "invalid-argument",
      error.issues.map((i) => i.message).join(", "),
    );
  }

  const deleted = await RecurringAccountRepository.delete(
    data.recurringAccountId,
  );

  await reconcileGroupTransactions(data.recurringAccountId, [], {
    type: deleted.type,
    category: deleted.category,
    accountId: deleted.accountId,
    accountName: deleted.accountName,
    paymentMethod: deleted.paymentMethod,
    createdBy: caller.uid,
    origin: "auto",
  });

  logger.info("deleteRecurringAccount", {
    recurringAccountId: data.recurringAccountId,
  });

  return deleted;
});
