import { logger } from "firebase-functions";
import { onDocumentWritten } from "firebase-functions/v2/firestore";

import { AccountRepository } from "../repositories/account.repository";
import { FinanceSettingsRepository } from "../repositories/finance-settings.repository";
import { SubcategoryRepository } from "../repositories/subcategory.repository";
import { CONTRACT_SUBCATEGORY } from "../utils/contract-subcategory.const";
import {
  addMonths,
  computeRecurringCount,
  dueDateForMonth,
  splitAmount,
} from "../utils/recurrence.util";
import {
  reconcileGroupTransactions,
  type DesiredOccurrence,
  type ReconcileBaseFields,
} from "../utils/reconcile-group.util";

type ContractPaymentMethod = "pix" | "boleto" | "cartao";

/** Formato de `companies/{companyId}` relevante aqui — `CompanyDocument` não é exportado por `functions-shared`, então lemos o shape direto do evento. */
interface CompanyFinancialSnapshot {
  displayName: string;
  financial?: {
    contractType?: "mrr" | "tcv";
    mrr?: {
      monthlyValue: number;
      paymentMethod: ContractPaymentMethod;
      dueDay: number;
      startDate: number;
      endDate?: number;
    };
    tcv?: {
      totalValue: number;
      paymentType: "avista" | "parcelado";
      paymentMethod?: ContractPaymentMethod;
      installments?: number;
      installmentValue?: number;
      startDate: number;
      endDate: number;
    };
  };
}

function mrrOccurrences(
  mrr: NonNullable<CompanyFinancialSnapshot["financial"]>["mrr"],
): DesiredOccurrence[] {
  if (!mrr) return [];
  const count = computeRecurringCount(
    dueDateForMonth(mrr.startDate, mrr.dueDay),
    mrr.endDate,
  );
  return Array.from({ length: count }, (_, i) => ({
    installmentIndex: i + 1,
    amount: mrr.monthlyValue,
    dueDate: dueDateForMonth(addMonths(mrr.startDate, i), mrr.dueDay),
    accrualDate: addMonths(mrr.startDate, i),
  }));
}

function tcvOccurrences(
  tcv: NonNullable<CompanyFinancialSnapshot["financial"]>["tcv"],
): DesiredOccurrence[] {
  if (!tcv) return [];
  if (tcv.paymentType === "avista") {
    return [
      {
        installmentIndex: 1,
        amount: tcv.totalValue,
        dueDate: tcv.startDate,
        accrualDate: tcv.startDate,
      },
    ];
  }
  const installments = tcv.installments ?? 1;
  const amounts = tcv.installmentValue
    ? new Array<number>(installments).fill(tcv.installmentValue)
    : splitAmount(tcv.totalValue, installments);
  return amounts.map((amount, i) => ({
    installmentIndex: i + 1,
    amount,
    dueDate: addMonths(tcv.startDate, i),
    accrualDate: addMonths(tcv.startDate, i),
  }));
}

/**
 * Mantém as Contas a Receber (`finance_transactions`) de cada empresa em sincronia com o
 * contrato administrativo (`company.financial.mrr`/`tcv`) sempre que a empresa é salva.
 * Nunca apaga/edita transações `realizado` — só reconcilia as `previsto` de cada grupo
 * (`{companyId}-mrr` / `{companyId}-tcv`, um por tipo de contrato possível).
 */
export const onCompanyFinancialChanged = onDocumentWritten(
  "companies/{companyId}",
  async (event) => {
    const companyId = event.params.companyId;
    const before = event.data?.before?.exists
      ? (event.data.before.data() as CompanyFinancialSnapshot)
      : undefined;
    const after = event.data?.after?.exists
      ? (event.data.after.data() as CompanyFinancialSnapshot)
      : undefined;

    // Empresa deletada: `CompanyRepository.deleteCompany` já limpa `finance_transactions`.
    if (!after) {
      return;
    }

    const beforeFinancial = JSON.stringify(before?.financial ?? null);
    const afterFinancial = JSON.stringify(after.financial ?? null);
    if (beforeFinancial === afterFinancial) {
      return;
    }

    const settings = await FinanceSettingsRepository.getGeneral();
    if (!settings.defaultReceivableAccountId) {
      logger.warn(
        "onCompanyFinancialChanged: sem conta padrão configurada (Configurações → Financeiro), pulando geração",
        { companyId },
      );
      return;
    }
    const account = await AccountRepository.getById(
      settings.defaultReceivableAccountId,
    ).catch(() => undefined);
    if (!account) {
      logger.warn(
        "onCompanyFinancialChanged: conta padrão configurada não existe mais",
        { companyId, accountId: settings.defaultReceivableAccountId },
      );
      return;
    }

    const contractType = after.financial?.contractType;

    for (const key of ["mrr", "tcv"] as const) {
      const groupId = `${companyId}-${key}`;
      const isActive = contractType === key;
      const desired = !isActive
        ? []
        : key === "mrr"
          ? mrrOccurrences(after.financial?.mrr)
          : tcvOccurrences(after.financial?.tcv);

      if (desired.length === 0) {
        await reconcileGroupTransactions(groupId, [], {
          type: "entrada",
          category: CONTRACT_SUBCATEGORY[key].category,
          accountId: account.accountId,
          accountName: account.name,
          paymentMethod: "pix",
          createdBy: "system:contract-sync",
          origin: "auto",
        } satisfies ReconcileBaseFields);
        continue;
      }

      const subcategory = await SubcategoryRepository.findOrCreate(
        CONTRACT_SUBCATEGORY[key].category,
        CONTRACT_SUBCATEGORY[key].name,
      );

      const paymentMethod: ContractPaymentMethod =
        (key === "mrr"
          ? after.financial?.mrr?.paymentMethod
          : after.financial?.tcv?.paymentMethod) ?? "pix";

      const base: ReconcileBaseFields = {
        type: "entrada",
        category: subcategory.categoryType,
        subcategoryId: subcategory.subcategoryId,
        subcategoryName: subcategory.name,
        companyId,
        companyName: after.displayName,
        paymentMethod,
        accountId: account.accountId,
        accountName: account.name,
        description:
          key === "mrr" ? "Mensalidade (MRR)" : "Contrato fechado (TCV)",
        isRecurring: key === "mrr" && !after.financial?.mrr?.endDate,
        createdBy: "system:contract-sync",
        origin: "auto",
      };

      await reconcileGroupTransactions(groupId, desired, base);
    }

    logger.info("onCompanyFinancialChanged: reconciliado", {
      companyId,
      contractType,
    });
  },
);
