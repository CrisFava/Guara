export const TRANSACTION_TYPES = ['entrada', 'saida'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const TRANSACTION_STATUSES = [
  'previsto',
  'realizado',
  'atrasado',
] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

/** "atrasado" é calculado, nunca gravado — só esses dois são atribuíveis na edição. */
export const EDITABLE_TRANSACTION_STATUSES = ['previsto', 'realizado'] as const;
export type EditableTransactionStatus =
  (typeof EDITABLE_TRANSACTION_STATUSES)[number];

export const PAYMENT_METHODS = [
  'pix',
  'boleto',
  'transferencia',
  'cartao',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const FINANCE_CATEGORY_TYPES = [
  'receitaRecorrente',
  'receitaPontual',
  'receitaVariavel',
  'custo',
  'despesa',
  'proLabore',
  'imposto',
] as const;
export type FinanceCategoryType = (typeof FINANCE_CATEGORY_TYPES)[number];

export const TRANSACTION_TYPE_CATEGORY_TYPES: Record<
  TransactionType,
  FinanceCategoryType[]
> = {
  entrada: ['receitaRecorrente', 'receitaPontual', 'receitaVariavel'],
  saida: ['custo', 'despesa', 'proLabore', 'imposto'],
};

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  entrada: 'Entrada',
  saida: 'Saída',
};

export const TRANSACTION_STATUS_LABELS: Record<TransactionStatus, string> = {
  previsto: 'Previsto',
  realizado: 'Realizado',
  atrasado: 'Atrasado',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'PIX',
  boleto: 'Boleto',
  transferencia: 'Transferência',
  cartao: 'Cartão',
};

export const FINANCE_CATEGORY_TYPE_LABELS: Record<FinanceCategoryType, string> =
  {
    receitaRecorrente: 'Receita Recorrente',
    receitaPontual: 'Receita Pontual',
    receitaVariavel: 'Receita Variável',
    custo: 'Custos',
    despesa: 'Despesas',
    proLabore: 'Pró-Labore',
    imposto: 'Impostos',
  };

export const ACCOUNT_TYPES = ['corrente', 'poupanca'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  corrente: 'Conta corrente',
  poupanca: 'Conta poupança',
};

export const HOLDER_DOCUMENT_TYPES = ['cpf', 'cnpj'] as const;
export type HolderDocumentType = (typeof HOLDER_DOCUMENT_TYPES)[number];

export const HOLDER_DOCUMENT_TYPE_LABELS: Record<HolderDocumentType, string> = {
  cpf: 'CPF',
  cnpj: 'CNPJ',
};

export const INTEGRATION_ENVIRONMENTS = ['sandbox', 'production'] as const;
export type IntegrationEnvironment = (typeof INTEGRATION_ENVIRONMENTS)[number];

export const INTEGRATION_ENVIRONMENT_LABELS: Record<
  IntegrationEnvironment,
  string
> = {
  sandbox: 'Sandbox',
  production: 'Produção',
};

export interface Transaction {
  transactionId: string;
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
  dueDate: number;
  accrualDate: number;
  paidDate?: number;
  description?: string;
  groupId?: string;
  installmentIndex?: number;
  installmentTotal?: number;
  isRecurring?: boolean;
  externalId?: string;
  origin: 'manual' | 'asaas' | 'contas' | 'auto';
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface SaveTransactionDTO {
  transactionId?: string;
  type: TransactionType;
  category: FinanceCategoryType;
  subcategoryId?: string;
  companyId?: string;
  /** Rótulo livre de cliente/projeto, usado só quando `companyId` não é informado. */
  companyName?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  accountId: string;
  dueDate: number;
  accrualDate: number;
  description?: string;
  /** Só editável numa transação existente que já faz parte de um grupo parcelado. */
  installmentIndex?: number;
  /** Só no create; divide o valor entre N parcelas mensais compartilhando um `groupId`. Exclusivo com `isRecurring`. */
  installments?: number;
  /** Só no create; gera ocorrências mensais repetindo o mesmo valor até `recurrenceEndDate` (ou um horizonte padrão de 12 meses). Exclusivo com `installments`. */
  isRecurring?: boolean;
  recurrenceEndDate?: number;
  /** `"asaas"` é exclusivo do webhook de pagamento. */
  origin?: 'manual' | 'contas';
}

export interface CompanyContractSummary {
  companyId: string;
  displayName: string;
  contractType: 'mrr' | 'tcv';
  category: FinanceCategoryType;
  subcategoryId: string;
  subcategoryName: string;
  mrr?: {
    monthlyValue: number;
    paymentMethod: PaymentMethod;
    dueDay: number;
    loyaltyMonths?: number;
    startDate: number;
    endDate?: number;
  };
  tcv?: {
    totalValue: number;
    paymentType: 'avista' | 'parcelado';
    paymentMethod?: PaymentMethod;
    installments?: number;
    installmentValue?: number;
    startDate: number;
    endDate: number;
  };
}

export interface FinanceSubcategory {
  subcategoryId: string;
  categoryType: FinanceCategoryType;
  name: string;
  order: number;
}

export interface SaveFinanceSubcategoryDTO {
  subcategoryId?: string;
  categoryType: FinanceCategoryType;
  name: string;
  order?: number;
}

export interface FinanceAccount {
  accountId: string;
  name: string;
  bankCode?: string;
  bankName?: string;
  agency?: string;
  agencyDigit?: string;
  accountNumber?: string;
  accountDigit?: string;
  accountType?: AccountType;
  holderName?: string;
  holderDocumentType?: HolderDocumentType;
  holderDocument?: string;
  pixKey?: string;
  asaasWalletId?: string;
}

export interface SaveFinanceAccountDTO {
  accountId?: string;
  name: string;
  bankCode?: string;
  bankName?: string;
  agency?: string;
  agencyDigit?: string;
  accountNumber?: string;
  accountDigit?: string;
  accountType?: AccountType;
  holderName?: string;
  holderDocumentType?: HolderDocumentType;
  holderDocument?: string;
  pixKey?: string;
  asaasWalletId?: string;
}

export interface AsaasSettings {
  configured: boolean;
  environment?: IntegrationEnvironment;
  updatedAt?: number;
}

export interface SaveAsaasSettingsDTO {
  environment: IntegrationEnvironment;
}

export interface FinanceGeneralSettings {
  /** Conta usada nas Contas a Receber geradas automaticamente a partir do contrato (MRR/TCV) de cada empresa. */
  defaultReceivableAccountId?: string;
  /** Conta usada nas entradas importadas do extrato Asaas. */
  defaultAsaasAccountId?: string;
  updatedAt?: number;
}

export interface SaveFinanceGeneralSettingsDTO {
  defaultReceivableAccountId?: string;
  defaultAsaasAccountId?: string;
}

export interface ImportAsaasTransactionsDTO {
  startDate?: number;
  finishDate?: number;
}

export interface ImportAsaasTransactionsResult {
  imported: number;
  skipped: number;
  total: number;
}

export interface ProLaboreSettings {
  /** Percentual (0-100) aplicado sobre o lucro realizado do mês fechado. */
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

export interface FinanceRecurringAccount {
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

export interface SaveFinanceRecurringAccountDTO {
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
