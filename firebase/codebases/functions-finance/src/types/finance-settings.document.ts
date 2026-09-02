import { Timestamp } from "firebase-admin/firestore";

/** Firestore: `finance_settings/general`. Configurações gerais do módulo financeiro. */
export interface FinanceGeneralSettingsDocument {
  /** Conta usada nas Contas a Receber geradas automaticamente a partir do contrato (MRR/TCV) de cada empresa. */
  defaultReceivableAccountId?: string;
  /** Conta usada nas entradas importadas do extrato Asaas (`importAsaasTransactions`). */
  defaultAsaasAccountId?: string;
  updatedAt: Timestamp;
}

export interface FinanceGeneralSettingsDTO {
  defaultReceivableAccountId?: string;
  defaultAsaasAccountId?: string;
  updatedAt?: number;
}

export interface SaveFinanceGeneralSettingsDTO {
  defaultReceivableAccountId?: string;
  defaultAsaasAccountId?: string;
}

/** Firestore: `finance_settings/proLabore`. */
export interface ProLaboreSettingsDocument {
  /** Percentual (0-100) aplicado sobre o lucro realizado do mês fechado. */
  percentage: number;
  accountId: string;
  /** Dia de vencimento (1-31, clampado) da transação gerada. */
  dueDay: number;
  updatedAt: Timestamp;
}

export interface ProLaboreSettingsDTO {
  percentage?: number;
  accountId?: string;
  dueDay?: number;
  updatedAt?: number;
}

export interface SaveProLaboreSettingsDTO {
  percentage: number;
  accountId: string;
  dueDay: number;
}
