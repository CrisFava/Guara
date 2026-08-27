import { database, auth } from "../../utils/firebase";
import { AdminResumeDTO, AdminProfileDTO } from "./admin.dtos";
import { HttpsError } from "firebase-functions/https";
import { AdminDocument } from "./admin.document";
import { FieldPath, FieldValue, Timestamp } from "firebase-admin/firestore";
import {
  CompleteProfileDTO,
  UpdateProfileDTO,
  UserProfileDTO,
} from "../user/user.dto";
import { AdminPermission } from "../../types/accessLevel.type";
import { decodeCursor, encodeCursor } from "../../utils/pagination.util";
import type {
  PaginatedRequest,
  PaginatedResponse,
} from "../../types/pagination.type";

/** Firestore: `admins` (top-level). Admin access level/permissions live in Firebase Auth custom claims, not this doc. */
export default class AdminRepository {
  private static adminsCollection = database.collection("admins");

  static async create(uid: string, email: string, data: CompleteProfileDTO) {
    const adminRef = this.adminsCollection.doc(uid);

    await adminRef.set({
      name: data.name,
      email: email,
      phone: data.phone,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  static async getProfile(uid: string): Promise<UserProfileDTO> {
    const doc = await this.adminsCollection.doc(uid).get();

    if (!doc.exists) {
      throw new HttpsError("not-found", "Administrador não encontrado!");
    }

    const admin = doc.data() as AdminDocument;

    return {
      ...admin,
      uid: doc.id,
      createdAt: admin.createdAt.toMillis(),
      updatedAt: admin.updatedAt.toMillis(),
    };
  }

  /** Joins the `admins` docs with each uid's Firebase Auth custom claims (accessLevel/permissions). */
  static async listAll(): Promise<AdminProfileDTO[]> {
    const snapshot = await this.adminsCollection
      .orderBy("createdAt", "desc")
      .get();

    if (snapshot.empty) return [];

    const profileDocs = snapshot.docs.map((doc) => ({
      uid: doc.id,
      data: doc.data() as AdminDocument,
    }));

    const { users } = await auth.getUsers(
      profileDocs.map(({ uid }) => ({ uid })),
    );
    const claimsMap = new Map(users.map((u) => [u.uid, u.customClaims ?? {}]));

    return profileDocs.map(({ uid, data }) => {
      const claims = claimsMap.get(uid) ?? {};
      return {
        uid,
        name: data.name,
        email: data.email,
        phone: data.phone,
        accessLevel: (claims["accessLevel"] ?? "admin") as
          AdminProfileDTO["accessLevel"],
        permissions: (claims["permissions"] ?? []) as string[],
        createdAt: data.createdAt.toMillis(),
        updatedAt: data.updatedAt.toMillis(),
      };
    });
  }

  /** Junta os docs paginados com as claims do Firebase Auth — só depois de saber quais uids entram na página, já que `auth.getUsers` não é algo que dê pra fazer via `.where()`. */
  private static async joinWithClaims(
    docs: FirebaseFirestore.QueryDocumentSnapshot[],
  ): Promise<AdminProfileDTO[]> {
    if (docs.length === 0) {
      return [];
    }

    const profileDocs = docs.map((doc) => ({
      uid: doc.id,
      data: doc.data() as AdminDocument,
    }));
    const { users } = await auth.getUsers(
      profileDocs.map(({ uid }) => ({ uid })),
    );
    const claimsMap = new Map(users.map((u) => [u.uid, u.customClaims ?? {}]));

    return profileDocs.map(({ uid, data }) => {
      const claims = claimsMap.get(uid) ?? {};
      return {
        uid,
        name: data.name,
        email: data.email,
        phone: data.phone,
        accessLevel: (claims["accessLevel"] ?? "admin") as
          AdminProfileDTO["accessLevel"],
        permissions: (claims["permissions"] ?? []) as string[],
        createdAt: data.createdAt.toMillis(),
        updatedAt: data.updatedAt.toMillis(),
      };
    });
  }

  /**
   * Página da lista de administradores (infinite scroll). `listAll`
   * continua sendo o lookup de conjunto completo usado em vários outros
   * lugares (seletor de responsável, filtro de workspace etc) — aditivo.
   * Não usa `paginateQuery` porque o join com claims do Auth é assíncrono e
   * só pode rodar depois de saber quais docs entram na página.
   */
  static async listPage(
    params: PaginatedRequest<{ search?: string }>,
  ): Promise<PaginatedResponse<AdminProfileDTO>> {
    const { cursor, limit, filters } = params;
    const search = filters?.search?.trim().toLowerCase();
    const effectiveLimit = Math.min(Math.max(limit, 1), 100);

    if (!search) {
      let query: FirebaseFirestore.Query = this.adminsCollection
        .orderBy("createdAt", "desc")
        .orderBy(FieldPath.documentId(), "desc");

      if (cursor) {
        const [createdAtMs, docId] = decodeCursor(cursor) as [number, string];
        query = query.startAfter(Timestamp.fromMillis(createdAtMs), docId);
      }

      const snap = await query.limit(effectiveLimit + 1).get();
      const hasMore = snap.docs.length > effectiveLimit;
      const docs = hasMore ? snap.docs.slice(0, effectiveLimit) : snap.docs;
      const items = await this.joinWithClaims(docs);

      const lastDoc = docs[docs.length - 1];
      const nextCursor =
        hasMore && lastDoc
          ? encodeCursor([
              (lastDoc.data() as AdminDocument).createdAt.toMillis(),
              lastDoc.id,
            ])
          : null;

      return { items, nextCursor };
    }

    const snap = await this.adminsCollection.get();
    const matches = snap.docs.filter((doc) => {
      const data = doc.data() as AdminDocument;
      return (
        data.name?.toLowerCase().includes(search) ||
        data.email?.toLowerCase().includes(search)
      );
    });
    matches.sort(
      (a, b) =>
        (b.data() as AdminDocument).createdAt.toMillis() -
        (a.data() as AdminDocument).createdAt.toMillis(),
    );

    const offset = cursor ? (decodeCursor(cursor)[0] as number) : 0;
    const page = matches.slice(offset, offset + effectiveLimit);
    const nextOffset = offset + effectiveLimit;
    const nextCursor =
      nextOffset < matches.length ? encodeCursor([nextOffset]) : null;

    return { items: await this.joinWithClaims(page), nextCursor };
  }

  static async update({ targetId, ...data }: UpdateProfileDTO) {
    const ref = this.adminsCollection.doc(targetId);
    const doc = await ref.get();

    if (!doc.exists) {
      throw new HttpsError("not-found", "Administrador não encontrado!");
    }

    await ref.set(
      {
        ...data,
        updatedAt: FieldValue.serverTimestamp(),
      },
      {
        merge: true,
      },
    );
  }

  static async delete(uid: string) {
    const ref = this.adminsCollection.doc(uid);
    const doc = await ref.get();

    if (!doc.exists) {
      throw new HttpsError("not-found", "Administrador não encontrado!");
    }

    await ref.delete();
  }

  /** Uids of admins that either are `owner` or hold the given permission — used by NotificationRepository to resolve targets. */
  static async listUidsWithPermission(
    permission: AdminPermission,
  ): Promise<string[]> {
    const admins = await this.listAll();
    return admins
      .filter(
        (a) => a.accessLevel === "owner" || a.permissions.includes(permission),
      )
      .map((a) => a.uid);
  }

  static async listUidsByAccessLevel(
    level: "owner" | "admin",
  ): Promise<string[]> {
    const admins = await this.listAll();
    return admins
      .filter((a) => a.accessLevel === level)
      .map((a) => a.uid);
  }

  static async addFcmToken(uid: string, token: string): Promise<void> {
    await this.adminsCollection.doc(uid).update({
      fcmTokens: FieldValue.arrayUnion(token),
    });
  }

  static async removeFcmToken(uid: string, token: string): Promise<void> {
    await this.adminsCollection.doc(uid).update({
      fcmTokens: FieldValue.arrayRemove(token),
    });
  }

  static async getResumeByUid(uid: string): Promise<AdminResumeDTO> {
    const doc = await this.adminsCollection.doc(uid).get();

    if (!doc.exists) {
      throw new HttpsError("not-found", "Administrador não encontrado!");
    }

    const admin = doc.data() as AdminDocument;

    return { uid, name: admin.name };
  }

  /** Busca vários admins de uma vez (um único round-trip via getAll), pra evitar N+1 ao resolver nomes em listas. */
  static async getNamesByUids(uids: string[]): Promise<Map<string, string>> {
    const uniqueUids = [...new Set(uids)];
    const map = new Map<string, string>();
    if (uniqueUids.length === 0) return map;

    const refs = uniqueUids.map((uid) => this.adminsCollection.doc(uid));
    const docs = await database.getAll(...refs);

    docs.forEach((doc, i) => {
      if (doc.exists) {
        const admin = doc.data() as AdminDocument;
        map.set(uniqueUids[i], admin.name);
      }
    });

    return map;
  }
}
