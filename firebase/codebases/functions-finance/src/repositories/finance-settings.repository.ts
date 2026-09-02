import { FieldValue } from "firebase-admin/firestore";

import { database } from "functions-shared";

import type {
  FinanceGeneralSettingsDocument,
  FinanceGeneralSettingsDTO,
  ProLaboreSettingsDocument,
  ProLaboreSettingsDTO,
} from "../types/finance-settings.document";

/** Firestore: `finance_settings` (top-level), um documento fixo por chave — sem lista. Mesmo padrão do `integration_settings`. */
export class FinanceSettingsRepository {
  private static col = database.collection("finance_settings");

  static async getGeneral(): Promise<FinanceGeneralSettingsDTO> {
    const snap = await this.col.doc("general").get();
    if (!snap.exists) {
      return {};
    }
    const data = snap.data() as FinanceGeneralSettingsDocument;
    return {
      defaultReceivableAccountId: data.defaultReceivableAccountId,
      defaultAsaasAccountId: data.defaultAsaasAccountId,
      updatedAt: data.updatedAt?.toMillis(),
    };
  }

  static async saveGeneral(data: {
    defaultReceivableAccountId?: string;
    defaultAsaasAccountId?: string;
  }): Promise<FinanceGeneralSettingsDTO> {
    await this.col.doc("general").set(
      { ...data, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
    return this.getGeneral();
  }

  static async getProLabore(): Promise<ProLaboreSettingsDTO> {
    const snap = await this.col.doc("proLabore").get();
    if (!snap.exists) {
      return {};
    }
    const data = snap.data() as ProLaboreSettingsDocument;
    return {
      percentage: data.percentage,
      accountId: data.accountId,
      dueDay: data.dueDay,
      updatedAt: data.updatedAt?.toMillis(),
    };
  }

  static async saveProLabore(data: {
    percentage: number;
    accountId: string;
    dueDay: number;
  }): Promise<ProLaboreSettingsDTO> {
    await this.col
      .doc("proLabore")
      .set({ ...data, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return this.getProLabore();
  }
}
