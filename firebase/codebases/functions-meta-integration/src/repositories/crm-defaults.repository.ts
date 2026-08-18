import { FieldValue } from "firebase-admin/firestore";

import { database } from "functions-shared";

/**
 * Fallback de funil/quadro/origem pra leads do Facebook sem mapeamento de
 * formulário (`pages[].forms` ainda vazio — tela de mapeamento não existe).
 * Duplica o seed de `functions-company-crm` (mesmos nomes/ids/ordens) em vez
 * de importar aquele codebase, pra manter os dois módulos independentes —
 * ver [[feedback_module_independence_low_coupling]]. Os dois lêem/escrevem
 * as mesmas coleções, então o primeiro a rodar (CRM ou este webhook) semeia
 * os documentos e o outro só lê.
 */

const DEFAULT_CRM_FUNNEL_NAME = "Funil padrão";

const DEFAULT_CRM_COLUMNS = [
  { id: "leads", name: "Leads", color: "#94a3b8", order: 0, isFixed: true },
  {
    id: "qualificacao",
    name: "Qualificação",
    color: "#3b82f6",
    order: 1,
    isFixed: true,
  },
  { id: "visitas", name: "Visitas", color: "#f59e0b", order: 2, isFixed: true },
  {
    id: "propostas",
    name: "Propostas",
    color: "#f97316",
    order: 3,
    isFixed: true,
  },
  {
    id: "fechados",
    name: "Fechados",
    color: "#10b981",
    order: 4,
    isFixed: true,
  },
] as const;

/** Precisa ser um dos `DEFAULT_ORIGIN_NAMES` de company-crm — é o primeiro deles e a origem seedada quando a coleção está vazia. */
const DEFAULT_ORIGIN_NAME = "Meta Ads";

export class CrmDefaultsRepository {
  private static funnelsCol(companyId: string) {
    return database
      .collection("companies")
      .doc(companyId)
      .collection("crm_funnels");
  }

  private static columnsCol(companyId: string, funnelId: string) {
    return this.funnelsCol(companyId).doc(funnelId).collection("crm_columns");
  }

  private static originsCol(companyId: string) {
    return database
      .collection("companies")
      .doc(companyId)
      .collection("crm_origins");
  }

  /** Funil marcado como isDefault; semeia um se a empresa ainda não tem nenhum funil. */
  static async getDefaultFunnelId(companyId: string): Promise<string> {
    const col = this.funnelsCol(companyId);

    return database.runTransaction(async (transaction) => {
      const snap = await transaction.get(col);
      if (!snap.empty) {
        const existingDefault = snap.docs.find((d) => d.data().isDefault);
        if (existingDefault) return existingDefault.id;
        return snap.docs[0].id;
      }

      const ref = col.doc();
      transaction.set(ref, {
        companyId,
        name: DEFAULT_CRM_FUNNEL_NAME,
        order: 0,
        isDefault: true,
        createdAt: FieldValue.serverTimestamp(),
      });
      return ref.id;
    });
  }

  /** Primeira coluna (por `order`) do funil; semeia as 5 colunas fixas se o funil ainda não tiver nenhuma. */
  static async getFirstColumnId(
    companyId: string,
    funnelId: string,
  ): Promise<string> {
    const col = this.columnsCol(companyId, funnelId);

    return database.runTransaction(async (transaction) => {
      const snap = await transaction.get(col);
      if (!snap.empty) {
        const sorted = snap.docs.sort(
          (a, b) => a.data().order - b.data().order,
        );
        return sorted[0].id;
      }

      for (const column of DEFAULT_CRM_COLUMNS) {
        transaction.set(col.doc(column.id), {
          companyId,
          funnelId,
          name: column.name,
          color: column.color,
          order: column.order,
          isFixed: column.isFixed,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      return DEFAULT_CRM_COLUMNS[0].id;
    });
  }

  /** Origem "Meta Ads"; semeia as origens padrão (mesmo `DEFAULT_ORIGIN_NAMES` de company-crm) se a empresa ainda não tiver nenhuma. */
  static async getDefaultOriginId(companyId: string): Promise<string> {
    const col = this.originsCol(companyId);

    return database.runTransaction(async (transaction) => {
      const snap = await transaction.get(col);
      if (!snap.empty) {
        const metaAds = snap.docs.find(
          (d) => d.data().name === DEFAULT_ORIGIN_NAME,
        );
        if (metaAds) return metaAds.id;
        return snap.docs[0].id;
      }

      const names = [
        "Meta Ads",
        "Google",
        "Indicação",
        "Site",
        "Instagram",
        "Youtube",
      ];
      let defaultOriginId = "";
      for (const name of names) {
        const ref = col.doc();
        transaction.set(ref, {
          companyId,
          name,
          createdAt: FieldValue.serverTimestamp(),
        });
        if (name === DEFAULT_ORIGIN_NAME) defaultOriginId = ref.id;
      }
      return defaultOriginId;
    });
  }
}
