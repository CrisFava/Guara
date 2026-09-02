import { Timestamp } from "firebase-admin/firestore";

import { FinanceCategoryType } from "./category.type";

export const TRANSACTION_TYPES = ["entrada", "saida"] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const TRANSACTION_STATUSES = ["previsto", "realizado"] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const PAYMENT_METHODS = [
  "pix",
  "boleto",
  "transferencia",
  "cartao",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const TRANSACTION_ORIGINS = [
  "manual",
  "asaas",
  "contas",
  "auto",
] as const;
export type TransactionOrigin = (typeof TRANSACTION_ORIGINS)[number];

export interface TransactionDocument {
  type: TransactionType;
  status: TransactionStatus;
  category: FinanceCategoryType;
  subcategoryId?: string;
  subcategoryName?: string;
  companyId?: string;
  companyName?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  accountId: string;
  accountName: string;
  dueDate: Timestamp;
  accrualDate: Timestamp;
  paidDate?: Timestamp;
  description?: string;
  groupId?: string;
  installmentIndex?: number;
  installmentTotal?: number;
  /** Marca um grupo "Recorrente" (horizonte aberto) em oposição a um "Parcelado" (contagem fixa). */
  isRecurring?: boolean;
  externalId?: string;
  origin: TransactionOrigin;
  /** Prefixos por palavra de companyName/subcategoryName/description, gerados por `buildSearchTokens` — usado pra busca livre via `array-contains`. */
  searchTokens?: string[];

  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
