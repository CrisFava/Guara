import { FieldValue } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/https";

import { database } from "functions-shared";
import {
  RecurringAccountDocument,
  RecurringAccountDTO,
} from "../types/recurring-account.document";

function toDTO(
  id: string,
  data: RecurringAccountDocument,
): RecurringAccountDTO {
  return {
    recurringAccountId: id,
    type: data.type,
    category: data.category,
    subcategoryId: data.subcategoryId,
    subcategoryName: data.subcategoryName,
    companyId: data.companyId,
    companyName: data.companyName,
    amount: data.amount,
    paymentMethod: data.paymentMethod,
    accountId: data.accountId,
    accountName: data.accountName,
    day: data.day,
    startMonth: data.startMonth,
    endMonth: data.endMonth,
    isRecurring: data.isRecurring,
    description: data.description,
    createdBy: data.createdBy,
    createdAt: data.createdAt?.toMillis() ?? 0,
    updatedAt: data.updatedAt?.toMillis() ?? 0,
  };
}

export interface SaveRecurringAccountInput {
  recurringAccountId?: string;
  type: RecurringAccountDocument["type"];
  category: RecurringAccountDocument["category"];
  subcategoryId?: string;
  subcategoryName?: string;
  companyId?: string;
  companyName?: string;
  amount: number;
  paymentMethod: RecurringAccountDocument["paymentMethod"];
  accountId: string;
  accountName: string;
  day: number;
  startMonth: number;
  endMonth?: number;
  isRecurring: boolean;
  description?: string;
  createdBy: string;
}

/** Firestore: `finance_recurring_accounts` (top-level). */
export class RecurringAccountRepository {
  static col = database.collection("finance_recurring_accounts");

  /** Cria/atualiza um cadastro de conta recorrente. A consistência entre `endMonth`/`isRecurring` já foi validada antes pelo schema zod. */
  static async save(
    data: SaveRecurringAccountInput,
  ): Promise<RecurringAccountDTO> {
    const { recurringAccountId, createdBy, endMonth, ...rest } = data;
    const ref = recurringAccountId
      ? this.col.doc(recurringAccountId)
      : this.col.doc();
    const isNew = !recurringAccountId;

    if (!isNew) {
      const existing = await ref.get();
      if (!existing.exists) {
        throw new HttpsError("not-found", "Cadastro não encontrado.");
      }
    }

    const payload: Record<string, unknown> = {
      ...rest,
      endMonth: endMonth ?? FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (isNew) {
      payload.createdBy = createdBy;
      payload.createdAt = FieldValue.serverTimestamp();
    }

    await ref.set(payload, { merge: true });

    const snap = await ref.get();
    return toDTO(snap.id, snap.data() as RecurringAccountDocument);
  }

  static async getById(
    recurringAccountId: string,
  ): Promise<RecurringAccountDTO> {
    const snap = await this.col.doc(recurringAccountId).get();
    if (!snap.exists) {
      throw new HttpsError("not-found", "Cadastro não encontrado.");
    }
    return toDTO(snap.id, snap.data() as RecurringAccountDocument);
  }

  static async listAll(): Promise<RecurringAccountDTO[]> {
    const snap = await this.col.orderBy("startMonth", "desc").get();
    return snap.docs.map((doc) =>
      toDTO(doc.id, doc.data() as RecurringAccountDocument),
    );
  }

  /** Retorna o DTO antes de removê-lo. */
  static async delete(
    recurringAccountId: string,
  ): Promise<RecurringAccountDTO> {
    const ref = this.col.doc(recurringAccountId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError("not-found", "Cadastro não encontrado.");
    }
    const recurringAccount = toDTO(
      recurringAccountId,
      snap.data() as RecurringAccountDocument,
    );
    await ref.delete();
    return recurringAccount;
  }
}
