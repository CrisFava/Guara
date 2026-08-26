import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/https";

import { database } from "functions-shared";
import { TransactionDocument } from "../types/transaction.document";
import { TransactionDTO } from "../types/transaction.dto";

function toDTO(id: string, data: TransactionDocument): TransactionDTO {
  return {
    transactionId: id,
    type: data.type,
    status: data.status,
    category: data.category,
    subcategoryId: data.subcategoryId,
    subcategoryName: data.subcategoryName,
    companyId: data.companyId,
    companyName: data.companyName,
    amount: data.amount,
    paymentMethod: data.paymentMethod,
    accountId: data.accountId,
    accountName: data.accountName,
    dueDate: data.dueDate.toMillis(),
    // Lançamentos criados antes do campo `accrualDate` existir não o têm salvo — cai pra `dueDate`.
    accrualDate: (data.accrualDate ?? data.dueDate).toMillis(),
    paidDate: data.paidDate?.toMillis(),
    description: data.description,
    groupId: data.groupId,
    installmentIndex: data.installmentIndex,
    installmentTotal: data.installmentTotal,
    externalId: data.externalId,
    origin: data.origin,
    createdBy: data.createdBy,
    createdAt: data.createdAt?.toMillis() ?? 0,
    updatedAt: data.updatedAt?.toMillis() ?? 0,
  };
}

export interface SaveTransactionInput {
  transactionId?: string;
  type: TransactionDocument["type"];
  category: TransactionDocument["category"];
  subcategoryId?: string;
  subcategoryName?: string;
  companyId?: string;
  companyName?: string;
  amount: number;
  paymentMethod: TransactionDocument["paymentMethod"];
  accountId: string;
  accountName: string;
  dueDate: number;
  accrualDate: number;
  description?: string;
  groupId?: string;
  installmentIndex?: number;
  installmentTotal?: number;
  isRecurring?: boolean;
  createdBy: string;
  origin?: TransactionDocument["origin"];
}

/** Firestore: `finance_transactions` (top-level). */
export class TransactionRepository {
  static col = database.collection("finance_transactions");

  /** Upserts a transaction; on create, defaults `status` to `"previsto"` and `origin` to `"manual"`. */
  static async save(data: SaveTransactionInput): Promise<TransactionDTO> {
    const { transactionId, dueDate, accrualDate, createdBy, origin, ...rest } =
      data;
    const ref = transactionId ? this.col.doc(transactionId) : this.col.doc();
    const isNew = !transactionId;

    if (!isNew) {
      const existing = await ref.get();
      if (!existing.exists) {
        throw new HttpsError("not-found", "Lançamento não encontrado.");
      }
    }

    const payload: Record<string, unknown> = {
      ...rest,
      dueDate: Timestamp.fromMillis(dueDate),
      accrualDate: Timestamp.fromMillis(accrualDate),
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (isNew) {
      payload.status = "previsto";
      // `origin` é imutável depois de criado — só é considerado no create.
      payload.origin = origin ?? "manual";
      payload.createdBy = createdBy;
      payload.createdAt = FieldValue.serverTimestamp();
    }

    await ref.set(payload, { merge: true });

    const snap = await ref.get();
    return toDTO(snap.id, snap.data() as TransactionDocument);
  }

  static async getById(transactionId: string): Promise<TransactionDTO> {
    const snap = await this.col.doc(transactionId).get();
    if (!snap.exists) {
      throw new HttpsError("not-found", "Lançamento não encontrado.");
    }
    return toDTO(snap.id, snap.data() as TransactionDocument);
  }

  static async listAll(): Promise<TransactionDTO[]> {
    const snap = await this.col.orderBy("dueDate", "desc").get();
    return snap.docs.map((doc) =>
      toDTO(doc.id, doc.data() as TransactionDocument),
    );
  }

  /** All transactions sharing a `groupId` (parcelamento/recorrência/contrato/cadastro). */
  static async listByGroupId(groupId: string): Promise<TransactionDTO[]> {
    const snap = await this.col.where("groupId", "==", groupId).get();
    return snap.docs.map((doc) =>
      toDTO(doc.id, doc.data() as TransactionDocument),
    );
  }

  /** All transactions whose `accrualDate` falls in `[startMs, endMs)`. Status/type/category are filtered in memory by the caller. */
  static async listByAccrualRange(
    startMs: number,
    endMs: number,
  ): Promise<TransactionDTO[]> {
    const snap = await this.col
      .where("accrualDate", ">=", Timestamp.fromMillis(startMs))
      .where("accrualDate", "<", Timestamp.fromMillis(endMs))
      .get();
    return snap.docs.map((doc) =>
      toDTO(doc.id, doc.data() as TransactionDocument),
    );
  }

  /** Sets `status` to `"realizado"` and records `paidDate`. */
  static async markPaid(
    transactionId: string,
    paidDate: number,
  ): Promise<TransactionDTO> {
    const ref = this.col.doc(transactionId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError("not-found", "Lançamento não encontrado.");
    }

    await ref.update({
      status: "realizado",
      paidDate: Timestamp.fromMillis(paidDate),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const updated = await ref.get();
    return toDTO(updated.id, updated.data() as TransactionDocument);
  }

  /** Sets `status` back to `"previsto"` and clears `paidDate`. */
  static async unmarkPaid(transactionId: string): Promise<TransactionDTO> {
    const ref = this.col.doc(transactionId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError("not-found", "Lançamento não encontrado.");
    }

    await ref.update({
      status: "previsto",
      paidDate: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const updated = await ref.get();
    return toDTO(updated.id, updated.data() as TransactionDocument);
  }

  /** Returns the transaction's DTO before removing it. */
  static async delete(transactionId: string): Promise<TransactionDTO> {
    const ref = this.col.doc(transactionId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError("not-found", "Lançamento não encontrado.");
    }

    const transaction = toDTO(
      transactionId,
      snap.data() as TransactionDocument,
    );
    await ref.delete();
    return transaction;
  }
}
