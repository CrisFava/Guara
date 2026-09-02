import { HttpsError } from "firebase-functions/https";
import { logger } from "firebase-functions";

import {
  CompanyRepository,
  onCallHandler,
  requireAccess,
} from "functions-shared";
import RecurringAccountSchema from "../data/recurring-account.schema";
import { AccountRepository } from "../repositories/account.repository";
import { RecurringAccountRepository } from "../repositories/recurring-account.repository";
import { SubcategoryRepository } from "../repositories/subcategory.repository";
import {
  addMonths,
  computeOccurrenceCount,
  dueDateForMonth,
} from "../utils/recurrence.util";
import {
  reconcileGroupTransactions,
  type DesiredOccurrence,
} from "../utils/reconcile-group.util";

const ACCESS = {
  minAccessLevel: "admin" as const,
  permissions: ["manage-finance" as const],
};

/**
 * Cria/atualiza um cadastro de conta recorrente (Contas a Receber ou a Pagar de valor
 * fixo repetido mensalmente) e já reconcilia `finance_transactions` na hora — ao
 * contrário do contrato de empresa (Firestore trigger), esse cadastro vive inteiramente
 * dentro de `functions-finance`, então a geração acontece direto aqui, sem trigger.
 * Auth: requireAccess(req, {minAccessLevel:"admin", permissions:["manage-finance"]}).
 * Schema: ../data/recurring-account.schema -> RecurringAccountSchema.saveSchema.
 */
export const saveRecurringAccountHandler = onCallHandler(async (req) => {
  const caller = requireAccess(req, ACCESS);

  const { success, data, error } = RecurringAccountSchema.saveSchema.safeParse(
    req.data,
  );
  if (!success) {
    throw new HttpsError(
      "invalid-argument",
      error.issues.map((i) => i.message).join(", "),
    );
  }

  const [subcategory, account, company] = await Promise.all([
    data.subcategoryId ?
      SubcategoryRepository.getById(data.subcategoryId) :
      Promise.resolve(undefined),
    AccountRepository.getById(data.accountId),
    data.companyId ?
      CompanyRepository.getCompanyResumeById(data.companyId) :
      Promise.resolve(undefined),
  ]);

  if (subcategory && subcategory.categoryType !== data.category) {
    throw new HttpsError(
      "invalid-argument",
      "Subcategoria não pertence à categoria selecionada.",
    );
  }

  const recurringAccount = await RecurringAccountRepository.save({
    recurringAccountId: data.recurringAccountId,
    type: data.type,
    category: data.category,
    subcategoryId: subcategory?.subcategoryId,
    subcategoryName: subcategory?.name,
    companyId: company?.companyId,
    companyName: company?.displayName ?? data.companyName,
    amount: data.amount,
    paymentMethod: data.paymentMethod,
    accountId: account.accountId,
    accountName: account.name,
    day: data.day,
    startMonth: data.startMonth,
    endMonth: data.endMonth,
    isRecurring: data.isRecurring,
    description: data.description,
    createdBy: caller.uid,
  });

  const count = computeOccurrenceCount(
    recurringAccount.startMonth,
    recurringAccount.endMonth,
  );
  const desired: DesiredOccurrence[] = Array.from(
    { length: count },
    (_, i) => ({
      installmentIndex: i + 1,
      amount: recurringAccount.amount,
      dueDate: dueDateForMonth(
        addMonths(recurringAccount.startMonth, i),
        recurringAccount.day,
      ),
      accrualDate: addMonths(recurringAccount.startMonth, i),
    }),
  );

  await reconcileGroupTransactions(
    recurringAccount.recurringAccountId,
    desired,
    {
      type: recurringAccount.type,
      category: recurringAccount.category,
      subcategoryId: recurringAccount.subcategoryId,
      subcategoryName: recurringAccount.subcategoryName,
      companyId: recurringAccount.companyId,
      companyName: recurringAccount.companyName,
      paymentMethod: recurringAccount.paymentMethod,
      accountId: recurringAccount.accountId,
      accountName: recurringAccount.accountName,
      description: recurringAccount.description,
      isRecurring: recurringAccount.isRecurring,
      createdBy: caller.uid,
      origin: "auto",
    },
  );

  logger.info("saveRecurringAccount", {
    recurringAccountId: recurringAccount.recurringAccountId,
    occurrences: desired.length,
  });

  return recurringAccount;
});
