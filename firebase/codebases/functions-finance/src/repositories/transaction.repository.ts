import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/https";

import {
  buildSearchTokens,
  database,
  decodeCursor,
  encodeCursor,
  paginateQuery,
  type OrderByField,
  type PaginatedRequest,
  type PaginatedResponse,
} from "functions-shared";
import { FinanceCategoryType } from "../types/category.type";
import {
  TransactionDocument,
  TransactionStatus,
  TransactionType,
} from "../types/transaction.document";
import { TransactionDTO } from "../types/transaction.dto";

export interface TransactionListFilters {
  type?: TransactionType;
  category?: FinanceCategoryType;
  /** "atrasado" não é um valor gravado — vira `status=="previsto" && dueDate<now` na query. */
  status?: TransactionStatus | "atrasado";
  /** Recorte por `accrualDate`, em millis (`[periodStart, periodEnd)`). */
  periodStart?: number;
  periodEnd?: number;
  search?: string;
}

/** `status` widened pra incluir "atrasado", que só existe como valor derivado na resposta (nunca gravado). */
type TransactionPageDTO = Omit<TransactionDTO, "status"> & {
  status: TransactionStatus | "atrasado";
};

function deriveStatus(data: TransactionDocument): TransactionStatus | "atrasado" {
  return data.status === "previsto" && data.dueDate.toMillis() < Date.now()
    ? "atrasado"
    : data.status;
}

function toPageDTO(
  doc: FirebaseFirestore.QueryDocumentSnapshot,
): TransactionPageDTO {
  const data = doc.data() as TransactionDocument;
  return { ...toDTO(doc.id, data), status: deriveStatus(data) };
}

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
  /** Só considerado no create — permite gravar um lançamento já `realizado` (ex: importação de extrato). Sem isso, cai pro default `"previsto"`. */
  status?: TransactionDocument["status"];
  /** Só considerado no create, junto de `status: "realizado"`. */
  paidDate?: number;
  /** Só considerado no create — id do sistema externo que originou o lançamento (ex: `asaas:<id>`), usado pra dedup em importações. */
  externalId?: string;
}

/** Firestore: `finance_transactions` (top-level). */
export class TransactionRepository {
  static col = database.collection("finance_transactions");

  /** Upserts a transaction; on create, defaults `status` to `"previsto"` and `origin` to `"manual"`. */
  static async save(data: SaveTransactionInput): Promise<TransactionDTO> {
    const {
      transactionId,
      dueDate,
      accrualDate,
      createdBy,
      origin,
      status,
      paidDate,
      externalId,
      ...rest
    } = data;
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
      searchTokens: buildSearchTokens(
        rest.companyName,
        rest.subcategoryName,
        rest.description,
      ),
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (isNew) {
      // `status`/`paidDate`/`externalId` só são considerados no create (ex: importação de
      // extrato já grava como `realizado`) — depois disso, status muda só via markPaid/unmarkPaid.
      payload.status = status ?? "previsto";
      if (paidDate !== undefined) {
        payload.paidDate = Timestamp.fromMillis(paidDate);
      }
      if (externalId !== undefined) {
        payload.externalId = externalId;
      }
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

  /**
   * Página da view "Lançamentos"/Pró-labore (não usada por Contas a Pagar/Receber,
   * que mantém o fetch completo — período recorta previsto/realizado, mas
   * "atrasado" sempre aparece, uma união que uma única query Firestore não
   * expressa). Firestore só aceita filtro de range (`<`,`<=`,`>`,`>=`,`!=`)
   * em UM campo por query, e exige que esse campo seja o primeiro do
   * `orderBy` — `status: "previsto"/"atrasado"` já usa um range em `dueDate`,
   * então não dá pra também aplicar o range de período (`accrualDate`) na
   * mesma query: cai no fallback de filtrar em memória (período + busca
   * incluídos) e paginar por offset. Fora desse caso — inclusive com
   * `filters.search` — período vira range real em `accrualDate`, busca vira
   * `searchTokens array-contains`, e pagina por cursor de verdade.
   */
  static async listPage(
    params: PaginatedRequest<TransactionListFilters>,
  ): Promise<PaginatedResponse<TransactionPageDTO>> {
    const { cursor, limit, filters } = params;
    const needsDueDateRange =
      filters?.status === "previsto" || filters?.status === "atrasado";

    let query: FirebaseFirestore.Query = this.col;
    if (filters?.type) {
      query = query.where("type", "==", filters.type);
    }
    if (filters?.category) {
      query = query.where("category", "==", filters.category);
    }
    if (filters?.status === "atrasado") {
      query = query
        .where("status", "==", "previsto")
        .where("dueDate", "<", Timestamp.fromMillis(Date.now()));
    } else if (filters?.status === "previsto") {
      query = query
        .where("status", "==", "previsto")
        .where("dueDate", ">=", Timestamp.fromMillis(Date.now()));
    } else if (filters?.status === "realizado") {
      query = query.where("status", "==", "realizado");
    }
    // Só aplica o range de período no Firestore quando não há outro range
    // (dueDate) já na query — do contrário fica pro filtro em memória abaixo.
    if (
      !needsDueDateRange &&
      filters?.periodStart !== undefined &&
      filters?.periodEnd !== undefined
    ) {
      query = query
        .where("accrualDate", ">=", Timestamp.fromMillis(filters.periodStart))
        .where("accrualDate", "<", Timestamp.fromMillis(filters.periodEnd));
    }

    const search = filters?.search?.trim().toLowerCase();

    if (!needsDueDateRange) {
      if (search) {
        query = query.where("searchTokens", "array-contains", search);
      }
      const orderBy: OrderByField[] = [
        { field: "accrualDate", direction: "desc", type: "timestamp" },
        { field: "__name__", direction: "desc", type: "docId" },
      ];
      return paginateQuery({ query, orderBy, cursor, limit, mapDoc: toPageDTO });
    }

    const snap = await query.get();
    const matches = snap.docs.filter((doc) => {
      const data = doc.data() as TransactionDocument;
      if (
        filters?.periodStart !== undefined &&
        filters?.periodEnd !== undefined
      ) {
        const accrualMs = data.accrualDate.toMillis();
        if (accrualMs < filters.periodStart || accrualMs >= filters.periodEnd) {
          return false;
        }
      }
      if (!search) {
        return true;
      }
      return data.searchTokens?.includes(search) ?? false;
    });
    matches.sort(
      (a, b) =>
        (b.data() as TransactionDocument).accrualDate.toMillis() -
        (a.data() as TransactionDocument).accrualDate.toMillis(),
    );

    const offset = cursor ? (decodeCursor(cursor)[0] as number) : 0;
    const effectiveLimit = Math.min(Math.max(limit, 1), 100);
    const page = matches.slice(offset, offset + effectiveLimit);
    const nextOffset = offset + effectiveLimit;
    const nextCursor =
      nextOffset < matches.length ? encodeCursor([nextOffset]) : null;

    return { items: page.map(toPageDTO), nextCursor };
  }

  /** Usado pra dedup em importações (ex: extrato Asaas) — `externalId` é gravado só no create. */
  static async findByExternalId(
    externalId: string,
  ): Promise<TransactionDTO | undefined> {
    const snap = await this.col
      .where("externalId", "==", externalId)
      .limit(1)
      .get();
    if (snap.empty) {
      return undefined;
    }
    return toDTO(snap.docs[0].id, snap.docs[0].data() as TransactionDocument);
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
