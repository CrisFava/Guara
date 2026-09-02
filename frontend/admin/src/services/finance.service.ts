import { httpsCallable } from 'firebase/functions';
import type {
  PaginatedRequestDTO,
  PaginatedResponseDTO,
} from 'frontend-shared/types/dtos/pagination.dto';
import { functions } from 'frontend-shared/utils/firebase.util';

import type {
  AsaasSettings,
  CompanyContractSummary,
  FinanceAccount,
  FinanceCategoryType,
  FinanceGeneralSettings,
  FinanceRecurringAccount,
  FinanceSubcategory,
  ImportAsaasTransactionsDTO,
  ImportAsaasTransactionsResult,
  ProLaboreSettings,
  SaveAsaasSettingsDTO,
  SaveFinanceAccountDTO,
  SaveFinanceGeneralSettingsDTO,
  SaveFinanceRecurringAccountDTO,
  SaveFinanceSubcategoryDTO,
  SaveProLaboreSettingsDTO,
  SaveTransactionDTO,
  Transaction,
  TransactionStatus,
  TransactionType,
} from '@/models/finance.model';

function withDerivedStatus(transaction: Transaction): Transaction {
  if (transaction.status === 'previsto' && transaction.dueDate < Date.now()) {
    return { ...transaction, status: 'atrasado' };
  }
  return transaction;
}

export interface TransactionListFilters {
  type?: TransactionType;
  category?: FinanceCategoryType;
  status?: TransactionStatus;
  periodStart?: number;
  periodEnd?: number;
  search?: string;
}

export default class FinanceService {
  private static listTransactionsCallable = httpsCallable<void, Transaction[]>(
    functions,
    'listTransactionsHandler',
  );

  private static listTransactionsPageCallable = httpsCallable<
    PaginatedRequestDTO<TransactionListFilters>,
    PaginatedResponseDTO<Transaction>
  >(functions, 'listTransactionsPageHandler');

  private static saveTransactionCallable = httpsCallable<
    SaveTransactionDTO,
    Transaction | Transaction[]
  >(functions, 'saveTransactionHandler');

  private static markTransactionPaidCallable = httpsCallable<
    { transactionId: string; paidDate: number },
    Transaction
  >(functions, 'markTransactionPaidHandler');

  private static unmarkTransactionPaidCallable = httpsCallable<
    { transactionId: string },
    Transaction
  >(functions, 'unmarkTransactionPaidHandler');

  private static deleteTransactionCallable = httpsCallable<
    { transactionId: string },
    Transaction
  >(functions, 'deleteTransactionHandler');

  private static listSubcategoriesCallable = httpsCallable<
    void,
    FinanceSubcategory[]
  >(functions, 'listSubcategoriesHandler');

  private static saveSubcategoryCallable = httpsCallable<
    SaveFinanceSubcategoryDTO,
    FinanceSubcategory
  >(functions, 'saveSubcategoryHandler');

  private static deleteSubcategoryCallable = httpsCallable<
    { subcategoryId: string },
    void
  >(functions, 'deleteSubcategoryHandler');

  private static listAccountsCallable = httpsCallable<void, FinanceAccount[]>(
    functions,
    'listAccountsHandler',
  );

  private static saveAccountCallable = httpsCallable<
    SaveFinanceAccountDTO,
    FinanceAccount
  >(functions, 'saveAccountHandler');

  private static deleteAccountCallable = httpsCallable<
    { accountId: string },
    void
  >(functions, 'deleteFinanceAccountHandler');

  private static getAsaasSettingsCallable = httpsCallable<void, AsaasSettings>(
    functions,
    'getAsaasSettingsHandler',
  );

  private static saveAsaasSettingsCallable = httpsCallable<
    SaveAsaasSettingsDTO,
    AsaasSettings
  >(functions, 'saveAsaasSettingsHandler');

  private static importAsaasTransactionsCallable = httpsCallable<
    ImportAsaasTransactionsDTO,
    ImportAsaasTransactionsResult
  >(functions, 'importAsaasTransactionsHandler');

  private static getCompanyContractSummaryCallable = httpsCallable<
    { companyId: string },
    CompanyContractSummary
  >(functions, 'getCompanyContractSummaryHandler');

  private static getFinanceSettingsCallable = httpsCallable<
    void,
    FinanceGeneralSettings
  >(functions, 'getFinanceSettingsHandler');

  private static saveFinanceSettingsCallable = httpsCallable<
    SaveFinanceGeneralSettingsDTO,
    FinanceGeneralSettings
  >(functions, 'saveFinanceSettingsHandler');

  private static getProLaboreSettingsCallable = httpsCallable<
    void,
    ProLaboreSettings
  >(functions, 'getProLaboreSettingsHandler');

  private static saveProLaboreSettingsCallable = httpsCallable<
    SaveProLaboreSettingsDTO,
    ProLaboreSettings
  >(functions, 'saveProLaboreSettingsHandler');

  private static listRecurringAccountsCallable = httpsCallable<
    void,
    FinanceRecurringAccount[]
  >(functions, 'listRecurringAccountsHandler');

  private static saveRecurringAccountCallable = httpsCallable<
    SaveFinanceRecurringAccountDTO,
    FinanceRecurringAccount
  >(functions, 'saveRecurringAccountHandler');

  private static deleteRecurringAccountCallable = httpsCallable<
    { recurringAccountId: string },
    FinanceRecurringAccount
  >(functions, 'deleteRecurringAccountHandler');

  static async listTransactions(): Promise<Transaction[]> {
    const r = await this.listTransactionsCallable();
    return r.data.map(withDerivedStatus);
  }

  /** `status` já vem derivado do backend (ver TransactionRepository.listPage) — não precisa de `withDerivedStatus`. */
  static async listTransactionsPage(
    params: PaginatedRequestDTO<TransactionListFilters>,
  ): Promise<PaginatedResponseDTO<Transaction>> {
    const r = await this.listTransactionsPageCallable(params);
    return r.data;
  }

  static async saveTransaction(
    dto: SaveTransactionDTO,
  ): Promise<Transaction | Transaction[]> {
    const r = await this.saveTransactionCallable(dto);
    return Array.isArray(r.data)
      ? r.data.map(withDerivedStatus)
      : withDerivedStatus(r.data);
  }

  static async markTransactionPaid(
    transactionId: string,
    paidDate: number = Date.now(),
  ): Promise<Transaction> {
    const r = await this.markTransactionPaidCallable({
      transactionId,
      paidDate,
    });
    return withDerivedStatus(r.data);
  }

  static async unmarkTransactionPaid(
    transactionId: string,
  ): Promise<Transaction> {
    const r = await this.unmarkTransactionPaidCallable({ transactionId });
    return withDerivedStatus(r.data);
  }

  static async deleteTransaction(transactionId: string): Promise<void> {
    await this.deleteTransactionCallable({ transactionId });
  }

  static async listSubcategories(): Promise<FinanceSubcategory[]> {
    const r = await this.listSubcategoriesCallable();
    return r.data;
  }

  static async saveSubcategory(
    dto: SaveFinanceSubcategoryDTO,
  ): Promise<FinanceSubcategory> {
    const r = await this.saveSubcategoryCallable(dto);
    return r.data;
  }

  static async deleteSubcategory(subcategoryId: string): Promise<void> {
    await this.deleteSubcategoryCallable({ subcategoryId });
  }

  static async listAccounts(): Promise<FinanceAccount[]> {
    const r = await this.listAccountsCallable();
    return r.data;
  }

  static async saveAccount(
    dto: SaveFinanceAccountDTO,
  ): Promise<FinanceAccount> {
    const r = await this.saveAccountCallable(dto);
    return r.data;
  }

  static async deleteAccount(accountId: string): Promise<void> {
    await this.deleteAccountCallable({ accountId });
  }

  static async getAsaasSettings(): Promise<AsaasSettings> {
    const r = await this.getAsaasSettingsCallable();
    return r.data;
  }

  static async saveAsaasSettings(
    dto: SaveAsaasSettingsDTO,
  ): Promise<AsaasSettings> {
    const r = await this.saveAsaasSettingsCallable(dto);
    return r.data;
  }

  static async importAsaasTransactions(
    dto: ImportAsaasTransactionsDTO = {},
  ): Promise<ImportAsaasTransactionsResult> {
    const r = await this.importAsaasTransactionsCallable(dto);
    return r.data;
  }

  static async getCompanyContractSummary(
    companyId: string,
  ): Promise<CompanyContractSummary> {
    const r = await this.getCompanyContractSummaryCallable({ companyId });
    return r.data;
  }

  static async getFinanceSettings(): Promise<FinanceGeneralSettings> {
    const r = await this.getFinanceSettingsCallable();
    return r.data;
  }

  static async saveFinanceSettings(
    dto: SaveFinanceGeneralSettingsDTO,
  ): Promise<FinanceGeneralSettings> {
    const r = await this.saveFinanceSettingsCallable(dto);
    return r.data;
  }

  static async getProLaboreSettings(): Promise<ProLaboreSettings> {
    const r = await this.getProLaboreSettingsCallable();
    return r.data;
  }

  static async saveProLaboreSettings(
    dto: SaveProLaboreSettingsDTO,
  ): Promise<ProLaboreSettings> {
    const r = await this.saveProLaboreSettingsCallable(dto);
    return r.data;
  }

  static async listRecurringAccounts(): Promise<FinanceRecurringAccount[]> {
    const r = await this.listRecurringAccountsCallable();
    return r.data;
  }

  static async saveRecurringAccount(
    dto: SaveFinanceRecurringAccountDTO,
  ): Promise<FinanceRecurringAccount> {
    const r = await this.saveRecurringAccountCallable(dto);
    return r.data;
  }

  static async deleteRecurringAccount(
    recurringAccountId: string,
  ): Promise<void> {
    await this.deleteRecurringAccountCallable({ recurringAccountId });
  }
}
