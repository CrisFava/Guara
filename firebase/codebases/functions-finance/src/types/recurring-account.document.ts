import { Timestamp } from "firebase-admin/firestore";

import { FinanceCategoryType } from "./category.type";
import { PaymentMethod, TransactionType } from "./transaction.document";

/**
 * Firestore: `finance_recurring_accounts` (top-level). Cadastro de uma Conta a Receber/Pagar
 * de valor fixo que se repete mensalmente — independente de contrato de empresa (esse é o
 * mecanismo do `onCompanyFinancialChanged` trigger, que reconcilia direto em `finance_transactions`
 * sem passar por este documento).
 */
export interface RecurringAccountDocument {
  type: TransactionType;
  category: FinanceCategoryType;
  subcategoryId?: string;
  subcategoryName?: string;
  companyId?: string;
  companyName?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  accountId: string;
  accountName: string;
  /** Dia de pagamento/recebimento (1-31, clampado ao último dia válido do mês). */
  day: number;
  /** Millis do primeiro dia do mês em que a recorrência começa. */
  startMonth: number;
  /** Millis do primeiro dia do último mês da recorrência. Ausente quando `isRecurring` é `true`. */
  endMonth?: number;
  /** `true` = sem data final, gera até `OPEN_ENDED_HORIZON_MONTHS` à frente. */
  isRecurring: boolean;
  description?: string;

  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RecurringAccountDTO {
  recurringAccountId: string;
  type: TransactionType;
  category: FinanceCategoryType;
  subcategoryId?: string;
  subcategoryName?: string;
  companyId?: string;
  companyName?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  accountId: string;
  accountName: string;
  day: number;
  startMonth: number;
  endMonth?: number;
  isRecurring: boolean;
  description?: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface SaveRecurringAccountDTO {
  recurringAccountId?: string;
  type: TransactionType;
  category: FinanceCategoryType;
  subcategoryId?: string;
  companyId?: string;
  companyName?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  accountId: string;
  day: number;
  startMonth: number;
  endMonth?: number;
  isRecurring: boolean;
  description?: string;
}

export interface DeleteRecurringAccountDTO {
  recurringAccountId: string;
}
