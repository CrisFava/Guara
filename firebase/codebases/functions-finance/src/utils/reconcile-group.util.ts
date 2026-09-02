import type { TransactionDocument } from "../types/transaction.document";
import {
  TransactionRepository,
  type SaveTransactionInput,
} from "../repositories/transaction.repository";

export interface DesiredOccurrence {
  installmentIndex: number;
  amount: number;
  dueDate: number;
  accrualDate: number;
}

export type ReconcileBaseFields = Omit<
  SaveTransactionInput,
  | "transactionId"
  | "amount"
  | "dueDate"
  | "accrualDate"
  | "groupId"
  | "installmentIndex"
  | "installmentTotal"
> & {
  type: TransactionDocument["type"];
  origin: TransactionDocument["origin"];
};

/**
 * Reconcilia o conjunto de transações `previsto` de um `groupId` (contrato de empresa,
 * cadastro de conta recorrente, ou pró-labore mensal) contra um conjunto desejado
 * recém-calculado — cria o que falta, atualiza o que mudou, apaga o que não é mais
 * desejado. Nunca toca em transações `realizado` (histórico de pagamento é fato
 * consumado): um installmentIndex já pago é ignorado por completo, mesmo que a
 * ocorrência desejada pra ele tenha mudado ou desaparecido.
 */
export async function reconcileGroupTransactions(
  groupId: string,
  desired: DesiredOccurrence[],
  base: ReconcileBaseFields,
): Promise<void> {
  const existing = await TransactionRepository.listByGroupId(groupId);
  const installmentTotal = desired.length || undefined;

  const realizadoIndexes = new Set(
    existing
      .filter((t) => t.status === "realizado")
      .map((t) => t.installmentIndex),
  );
  const previstoByIndex = new Map(
    existing
      .filter(
        (t): t is typeof t & { installmentIndex: number } =>
          t.status === "previsto" && t.installmentIndex !== undefined,
      )
      .map((t) => [t.installmentIndex, t] as const),
  );
  const desiredIndexes = new Set(desired.map((o) => o.installmentIndex));

  for (const occurrence of desired) {
    if (realizadoIndexes.has(occurrence.installmentIndex)) {
      continue;
    }

    const existingPrevisto = previstoByIndex.get(occurrence.installmentIndex);
    const unchanged =
      existingPrevisto &&
      existingPrevisto.amount === occurrence.amount &&
      existingPrevisto.dueDate === occurrence.dueDate &&
      existingPrevisto.accrualDate === occurrence.accrualDate;
    if (unchanged) {
      continue;
    }

    await TransactionRepository.save({
      transactionId: existingPrevisto?.transactionId,
      ...base,
      amount: occurrence.amount,
      dueDate: occurrence.dueDate,
      accrualDate: occurrence.accrualDate,
      groupId,
      installmentIndex: occurrence.installmentIndex,
      installmentTotal,
    });
  }

  for (const [index, transaction] of previstoByIndex) {
    if (!desiredIndexes.has(index)) {
      await TransactionRepository.delete(transaction.transactionId);
    }
  }
}
