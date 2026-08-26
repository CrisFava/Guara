import { logger } from "firebase-functions";
import { onSchedule } from "firebase-functions/scheduler";

import { AccountRepository } from "../repositories/account.repository";
import { FinanceSettingsRepository } from "../repositories/finance-settings.repository";
import { SubcategoryRepository } from "../repositories/subcategory.repository";
import { TransactionRepository } from "../repositories/transaction.repository";
import { dueDateForMonth } from "../utils/recurrence.util";
import { reconcileGroupTransactions } from "../utils/reconcile-group.util";

function previousMonthRange(now = Date.now()): {
  startMs: number;
  endMs: number;
  yearMonth: string;
} {
  const d = new Date(now);
  const startOfThisMonth = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  const startOfPrevMonth = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1);
  const prev = new Date(startOfPrevMonth);
  const yearMonth = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
  return { startMs: startOfPrevMonth, endMs: startOfThisMonth, yearMonth };
}

/**
 * Roda todo dia 1 às 3h (America/Sao_Paulo) e fecha o pró-labore do mês anterior:
 * percentual configurado sobre (receitas `realizado` − despesas `realizado`, excluindo a
 * própria categoria `proLabore` pra não retroalimentar em reprocessamentos). Gera/atualiza
 * uma única transação `saida`/`proLabore` no grupo `pro-labore-{yearMonth}` via o mesmo
 * `reconcileGroupTransactions` usado pelo contrato de empresa e pelo cadastro recorrente —
 * se já estiver `realizado`, não mexe.
 */
export const computeMonthlyProLabore = onSchedule(
  { schedule: "0 3 1 * *", timeZone: "America/Sao_Paulo" },
  async () => {
    const settings = await FinanceSettingsRepository.getProLabore();
    if (!settings.percentage || !settings.accountId) {
      logger.info(
        "computeMonthlyProLabore: pró-labore não configurado, pulando",
      );
      return;
    }

    const { startMs, endMs, yearMonth } = previousMonthRange();
    const transactions = await TransactionRepository.listByAccrualRange(
      startMs,
      endMs,
    );

    const receitas = transactions
      .filter((t) => t.type === "entrada" && t.status === "realizado")
      .reduce((sum, t) => sum + t.amount, 0);
    const despesas = transactions
      .filter(
        (t) =>
          t.type === "saida" &&
          t.status === "realizado" &&
          t.category !== "proLabore",
      )
      .reduce((sum, t) => sum + t.amount, 0);

    const lucro = Math.max(0, receitas - despesas);
    const amount = Math.round(lucro * (settings.percentage / 100) * 100) / 100;

    const account = await AccountRepository.getById(settings.accountId).catch(
      () => undefined,
    );
    if (!account) {
      logger.warn(
        "computeMonthlyProLabore: conta configurada não existe mais",
        { accountId: settings.accountId },
      );
      return;
    }

    const subcategory = await SubcategoryRepository.findOrCreate(
      "proLabore",
      "Pró-labore",
    );

    const groupId = `pro-labore-${yearMonth}`;
    const desired =
      amount > 0
        ? [
            {
              installmentIndex: 1,
              amount,
              // Vencimento no dia configurado do mês seguinte ao mês fechado.
              dueDate: dueDateForMonth(endMs, settings.dueDay ?? 5),
              accrualDate: startMs,
            },
          ]
        : [];

    await reconcileGroupTransactions(groupId, desired, {
      type: "saida",
      category: "proLabore",
      subcategoryId: subcategory.subcategoryId,
      subcategoryName: subcategory.name,
      // Sem forma de pagamento configurável no pró-labore — transferência é o padrão razoável
      // pra uma distribuição interna; editável no lançamento depois, se preciso.
      paymentMethod: "transferencia",
      accountId: account.accountId,
      accountName: account.name,
      description: `Pró-labore ${yearMonth} (${settings.percentage}% do lucro)`,
      createdBy: "system:pro-labore",
      origin: "auto",
    });

    logger.info("computeMonthlyProLabore: concluído", {
      yearMonth,
      lucro,
      amount,
    });
  },
);
