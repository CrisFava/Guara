import { FieldPath, Timestamp } from "firebase-admin/firestore";
import type { PaginatedResponse } from "../types/pagination.type";

type CursorValue = string | number | boolean | null;

/**
 * Um campo de ordenação usado tanto pra paginar quanto pra montar o cursor.
 * `type: "docId"` ordena/lê pelo ID do documento (`FieldPath.documentId()`)
 * em vez de um campo de dado — é o desempate padrão pra garantir que o
 * cursor seja estável mesmo quando o campo principal se repete entre docs.
 */
export interface OrderByField {
  field: string;
  direction: "asc" | "desc";
  type?: "timestamp" | "string" | "number" | "docId";
}

/**
 * O SDK cliente do Firebase Callable Functions às vezes serializa valores
 * `undefined` como `null` na indo pela rede (em vez de omitir a chave), então
 * o schema zod de cada handler paginado usa `.nullish()` nos filtros pra
 * aceitar isso — mas os tipos `XListFilters` dos repositórios só declaram
 * `| undefined`. Normaliza raso pra manter esses tipos simples do lado do
 * repositório: `null` vira `undefined`, campo por campo.
 */
type WithoutNull<T> = { [K in keyof T]: Exclude<T[K], null> };

export function normalizeNullishFilters<T extends Record<string, unknown>>(
  filters: T | null | undefined,
): WithoutNull<T> | undefined {
  if (!filters) {
    return undefined;
  }
  const normalized = {} as WithoutNull<T>;
  for (const key of Object.keys(filters) as (keyof T)[]) {
    const value = filters[key];
    normalized[key] = (value === null ? undefined : value) as WithoutNull<T>[keyof T];
  }
  return normalized;
}

export function encodeCursor(values: CursorValue[]): string {
  return Buffer.from(JSON.stringify(values), "utf8").toString("base64url");
}

export function decodeCursor(cursor: string): CursorValue[] {
  return JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
}

function readOrderValue(
  doc: FirebaseFirestore.QueryDocumentSnapshot,
  orderByField: OrderByField,
): CursorValue {
  if (orderByField.type === "docId") {
    return doc.id;
  }
  const raw: unknown = doc.get(orderByField.field);
  if (orderByField.type === "timestamp" && raw instanceof Timestamp) {
    return raw.toMillis();
  }
  return raw as CursorValue;
}

export interface PaginateQueryArgs<TDTO> {
  /** Já filtrada por `.where(...)` — este helper só cuida de ordenar/paginar. */
  query: FirebaseFirestore.Query;
  /** Sempre termine com um campo único (tipicamente `{ type: "docId" }`) como desempate. */
  orderBy: OrderByField[];
  cursor?: string | null;
  limit: number;
  /** Teto server-side, independente do que o cliente pedir. */
  maxLimit?: number;
  mapDoc: (doc: FirebaseFirestore.QueryDocumentSnapshot) => TDTO;
}

/**
 * Pagina uma query por cursor: busca `limit + 1` docs pra saber se há
 * próxima página sem uma segunda query de contagem, e monta o `nextCursor`
 * a partir dos valores dos campos de `orderBy` no último doc retornado
 * (não do snapshot em si — `startAfter` do Firestore precisa de valores de
 * campo, não é possível serializar um `DocumentSnapshot` na resposta).
 */
export async function paginateQuery<TDTO>({
  query,
  orderBy,
  cursor,
  limit,
  maxLimit = 100,
  mapDoc,
}: PaginateQueryArgs<TDTO>): Promise<PaginatedResponse<TDTO>> {
  const effectiveLimit = Math.min(Math.max(limit, 1), maxLimit);

  let orderedQuery = query;
  for (const orderByField of orderBy) {
    const fieldPath =
      orderByField.type === "docId" ? FieldPath.documentId() : orderByField.field;
    orderedQuery = orderedQuery.orderBy(fieldPath, orderByField.direction);
  }

  if (cursor) {
    orderedQuery = orderedQuery.startAfter(...decodeCursor(cursor));
  }

  const snap = await orderedQuery.limit(effectiveLimit + 1).get();
  const hasMore = snap.docs.length > effectiveLimit;
  const docs = hasMore ? snap.docs.slice(0, effectiveLimit) : snap.docs;

  const items = docs.map(mapDoc);

  const lastDoc = docs[docs.length - 1];
  const nextCursor =
    hasMore && lastDoc
      ? encodeCursor(orderBy.map((orderByField) => readOrderValue(lastDoc, orderByField)))
      : null;

  return { items, nextCursor };
}
