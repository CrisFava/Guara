import { FieldPath, Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { HttpsError } from "firebase-functions/https";
import { logger } from "firebase-functions";

import {
  onCallHandler,
  database,
  requireAccess,
  decodeCursor,
  encodeCursor,
  CompanyAuditDocument,
  AdminRepository,
} from "functions-shared";

import { collectAuditAdminUids, mapAuditLogDoc } from "../utils/audit-log.mapper";

const ACCESS = {
  minAccessLevel: "admin" as const,
};

const schema = z.object({
  cursor: z.string().nullish(),
  limit: z.number().int().min(1).max(100).default(50),
  filters: z
    .object({
      companyIds: z.array(z.string().min(1)).max(50).optional(),
    })
    .optional(),
});

/** Busca um teto por empresa pra depois mesclar/ordenar — não é o valor final da página, só o suficiente pra cobrir algumas páginas seguidas sem refazer a query. */
const FETCH_CAP_PER_COMPANY = 300;

/**
 * Lists audit logs across multiple/all companies (workspace-wide), paginada
 * por cursor.
 * Auth: `requireAccess` — minAccessLevel "admin".
 * Schema: inline `z.object({ cursor?, limit, filters?: { companyIds? } })`.
 * Deviates from the standard flow: direct Firestore calls, including a
 * `collectionGroup("audits")` query when no `companyIds` filter is given —
 * no repository used.
 *
 * As duas ramificações usam mecânicas de cursor diferentes: sem `companyIds`
 * é uma única `collectionGroup` query, então pagina por cursor real
 * (createdAt+docId). Com `companyIds`, junta N subcoleções (uma por
 * empresa) que o Firestore não sabe mesclar/paginar nativamente — busca um
 * teto por empresa, mescla+ordena em memória, e pagina esse array por
 * offset (mesma limitação já documentada pra busca livre em
 * `CompanyRepository.listPage`).
 */
export const listWorkspaceAuditLogsHandler = onCallHandler(async (req) => {
  requireAccess(req, ACCESS);

  const { success, data } = schema.safeParse(req.data ?? {});
  if (!success) {
    throw new HttpsError("invalid-argument", "Parâmetros inválidos!");
  }

  const { cursor, limit, filters } = data;
  const companyIds = filters?.companyIds;

  logger.info("listWorkspaceAuditLogs", {
    companyCount: companyIds?.length ?? 0,
    limit,
  });

  if (companyIds && companyIds.length > 0) {
    const snapshots = await Promise.all(
      companyIds.map((companyId) =>
        database
          .collection("companies")
          .doc(companyId)
          .collection("audits")
          .orderBy("createdAt", "desc")
          .limit(FETCH_CAP_PER_COMPANY)
          .get(),
      ),
    );

    const merged = snapshots
      .flatMap((snapshot) => snapshot.docs)
      .sort((a, b) => {
        const aData = a.data() as CompanyAuditDocument;
        const bData = b.data() as CompanyAuditDocument;
        return bData.createdAt.toMillis() - aData.createdAt.toMillis();
      });

    const offset = cursor ? (decodeCursor(cursor)[0] as number) : 0;
    const page = merged.slice(offset, offset + limit);
    const nextOffset = offset + limit;
    const nextCursor =
      nextOffset < merged.length ? encodeCursor([nextOffset]) : null;

    if (page.length === 0) {
      return { items: [], nextCursor: null };
    }

    const nameByUid = await AdminRepository.getNamesByUids(
      collectAuditAdminUids(page),
    );
    return { items: page.map((doc) => mapAuditLogDoc(doc, nameByUid)), nextCursor };
  }

  let query: FirebaseFirestore.Query = database
    .collectionGroup("audits")
    .orderBy("createdAt", "desc")
    .orderBy(FieldPath.documentId(), "desc");

  if (cursor) {
    const [createdAtMs, docId] = decodeCursor(cursor) as [number, string];
    query = query.startAfter(Timestamp.fromMillis(createdAtMs), docId);
  }

  const snap = await query.limit(limit + 1).get();
  const hasMore = snap.docs.length > limit;
  const docs = hasMore ? snap.docs.slice(0, limit) : snap.docs;

  if (docs.length === 0) {
    return { items: [], nextCursor: null };
  }

  const nameByUid = await AdminRepository.getNamesByUids(
    collectAuditAdminUids(docs),
  );
  const items = docs.map((doc) => mapAuditLogDoc(doc, nameByUid));

  const lastDoc = docs[docs.length - 1];
  const nextCursor = hasMore
    ? encodeCursor([
        (lastDoc.data() as CompanyAuditDocument).createdAt.toMillis(),
        lastDoc.id,
      ])
    : null;

  return { items, nextCursor };
});
