import { FieldValue } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/https";

import {
  database,
  decodeCursor,
  encodeCursor,
  paginateQuery,
  type OrderByField,
  type PaginatedRequest,
  type PaginatedResponse,
} from "functions-shared";
import { PlanDocument } from "../types/plan.document";
import { PlanDTO, SavePlanDTO } from "../types/plan.dto";

export interface PlanListFilters {
  /** Substring sobre `name`. */
  search?: string;
}

function toDTO(id: string, data: PlanDocument): PlanDTO {
  return {
    planId: id,
    name: data.name,
    billingType: data.billingType,
    value: data.value,
    features: data.features,
    taskLimit: data.taskLimit,
    createdAt: data.createdAt?.toMillis() ?? 0,
    updatedAt: data.updatedAt?.toMillis() ?? 0,
  };
}

/** Firestore: `plans` (top-level, global — not company-scoped since plans are global). */
export class PlanRepository {
  private static col = database.collection("plans");

  static async listAll(): Promise<PlanDTO[]> {
    const snap = await this.col.orderBy("name", "asc").get();
    return snap.docs.map((doc) => toDTO(doc.id, doc.data() as PlanDocument));
  }

  /** Página da lista de planos (infinite scroll). `listAll` continua servindo os demais consumidores. */
  static async listPage(
    params: PaginatedRequest<PlanListFilters>,
  ): Promise<PaginatedResponse<PlanDTO>> {
    const { cursor, limit, filters } = params;
    const query: FirebaseFirestore.Query = this.col;
    const search = filters?.search?.trim().toLowerCase();

    if (!search) {
      const orderBy: OrderByField[] = [
        { field: "name", direction: "asc" },
        { field: "__name__", direction: "asc", type: "docId" },
      ];
      return paginateQuery({
        query,
        orderBy,
        cursor,
        limit,
        mapDoc: (doc) => toDTO(doc.id, doc.data() as PlanDocument),
      });
    }

    const snap = await query.get();
    const matches = snap.docs.filter((doc) => {
      const data = doc.data() as PlanDocument;
      return data.name?.toLowerCase().includes(search);
    });
    matches.sort((a, b) =>
      (a.data() as PlanDocument).name.localeCompare((b.data() as PlanDocument).name),
    );

    const offset = cursor ? (decodeCursor(cursor)[0] as number) : 0;
    const effectiveLimit = Math.min(Math.max(limit, 1), 100);
    const page = matches.slice(offset, offset + effectiveLimit);
    const nextOffset = offset + effectiveLimit;
    const nextCursor =
      nextOffset < matches.length ? encodeCursor([nextOffset]) : null;

    return {
      items: page.map((doc) => toDTO(doc.id, doc.data() as PlanDocument)),
      nextCursor,
    };
  }

  static async save(data: SavePlanDTO): Promise<PlanDTO> {
    const { planId, ...rest } = data;
    const ref = planId ? this.col.doc(planId) : this.col.doc();
    const isNew = !planId;

    if (!isNew) {
      const existing = await ref.get();
      if (!existing.exists) {
        throw new HttpsError("not-found", "Plano não encontrado.");
      }
    }

    const payload: Record<string, unknown> = {
      ...rest,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (isNew) {
      payload.createdAt = FieldValue.serverTimestamp();
    }

    await ref.set(payload, { merge: true });

    const snap = await ref.get();
    return toDTO(snap.id, snap.data() as PlanDocument);
  }

  static async delete(planId: string): Promise<void> {
    const ref = this.col.doc(planId);
    const doc = await ref.get();
    if (!doc.exists) {
      throw new HttpsError("not-found", "Plano não encontrado.");
    }
    await ref.delete();
  }
}
