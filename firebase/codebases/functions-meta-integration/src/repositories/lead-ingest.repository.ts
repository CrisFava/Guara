import { FieldValue } from "firebase-admin/firestore";

import { database } from "functions-shared";
import type { LeadDocument } from "functions-shared";

export interface IncomingFacebookLead {
  funnelId: string;
  status: string;
  originId: string;
  tagIds: string[];
  name: string;
  phone: string;
  email?: string;
  externalLeadId: string;
  sourcePageId: string;
  sourceFormId: string;
}

/**
 * Cria leads vindos do webhook de Lead Ads direto em `companies/{companyId}/leads`
 * — mesma coleção de `functions-company-crm`, sem depender daquele codebase
 * (ver [[feedback_module_independence_low_coupling]]). Usa `LeadDocument`
 * de functions-shared, já compartilhado entre os dois módulos.
 */
export class LeadIngestRepository {
  private static col(companyId: string) {
    return database.collection("companies").doc(companyId).collection("leads");
  }

  /** A Meta pode reenviar a mesma notificação de webhook; dedupe por externalLeadId evita duplicar o lead. */
  static async existsByExternalId(
    companyId: string,
    externalLeadId: string,
  ): Promise<boolean> {
    const snap = await this.col(companyId)
      .where("externalLeadId", "==", externalLeadId)
      .limit(1)
      .get();
    return !snap.empty;
  }

  static async create(
    companyId: string,
    lead: IncomingFacebookLead,
  ): Promise<string> {
    const ref = this.col(companyId).doc();

    const payload: Omit<LeadDocument, "createdAt" | "updatedAt"> & {
      createdAt: FieldValue;
      updatedAt: FieldValue;
    } = {
      companyId,
      funnelId: lead.funnelId,
      status: lead.status,
      dealStatus: "aberto",
      name: lead.name,
      phone: lead.phone,
      email: lead.email,
      originId: lead.originId,
      tagIds: lead.tagIds,
      assignedTo: [],
      businessType: "outro",
      neighborhoods: [],
      acceptsNearbyNeighborhoods: false,
      priceMin: 0,
      priceMax: 1_000_000_000,
      preferences: [],
      hasApprovedOrSimulatedCredit: false,
      decidesAlone: true,
      consultedOtherRealtor: false,
      source: "facebook_ads",
      externalLeadId: lead.externalLeadId,
      sourcePageId: lead.sourcePageId,
      sourceFormId: lead.sourceFormId,
      createdBy: "facebook-lead-webhook",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    await ref.set(payload);
    return ref.id;
  }
}
