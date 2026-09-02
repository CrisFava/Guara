import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';

import type {
  ImportAsaasTransactionsDTO,
  SaveAsaasSettingsDTO,
  SaveFinanceAccountDTO,
  SaveFinanceGeneralSettingsDTO,
  SaveFinanceRecurringAccountDTO,
  SaveFinanceSubcategoryDTO,
  SaveProLaboreSettingsDTO,
  SaveTransactionDTO,
} from '@/models/finance.model';
import type { TransactionListFilters } from '@/services/finance.service';
import FinanceService from '@/services/finance.service';

const TRANSACTIONS_PAGE_SIZE = 30;

export const financeKeys = {
  transactions: ['finance-transactions'] as const,
  subcategories: ['finance-subcategories'] as const,
  accounts: ['finance-accounts'] as const,
  asaasSettings: ['finance-asaas-settings'] as const,
  generalSettings: ['finance-general-settings'] as const,
  proLaboreSettings: ['finance-prolabore-settings'] as const,
  recurringAccounts: ['finance-recurring-accounts'] as const,
};

export const transactionsQueryOptions = () =>
  queryOptions({
    queryKey: financeKeys.transactions,
    queryFn: () => FinanceService.listTransactions(),
  });

/**
 * Página da aba "Lançamentos"/Pró-labore. Contas a Pagar/Receber continua em
 * `transactionsQueryOptions` (fetch completo) — ver TransactionRepository.listPage.
 */
export const transactionsInfiniteQueryOptions = (
  filters: TransactionListFilters,
) =>
  infiniteQueryOptions({
    queryKey: [...financeKeys.transactions, 'infinite', filters] as const,
    queryFn: ({ pageParam }) =>
      FinanceService.listTransactionsPage({
        cursor: pageParam,
        limit: TRANSACTIONS_PAGE_SIZE,
        filters,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: 60_000,
  });

export const financeSubcategoriesQueryOptions = () =>
  queryOptions({
    queryKey: financeKeys.subcategories,
    queryFn: () => FinanceService.listSubcategories(),
  });

export const financeAccountsQueryOptions = () =>
  queryOptions({
    queryKey: financeKeys.accounts,
    queryFn: () => FinanceService.listAccounts(),
  });

export const asaasSettingsQueryOptions = () =>
  queryOptions({
    queryKey: financeKeys.asaasSettings,
    queryFn: () => FinanceService.getAsaasSettings(),
  });

export const financeGeneralSettingsQueryOptions = () =>
  queryOptions({
    queryKey: financeKeys.generalSettings,
    queryFn: () => FinanceService.getFinanceSettings(),
  });

export const proLaboreSettingsQueryOptions = () =>
  queryOptions({
    queryKey: financeKeys.proLaboreSettings,
    queryFn: () => FinanceService.getProLaboreSettings(),
  });

export const recurringAccountsQueryOptions = () =>
  queryOptions({
    queryKey: financeKeys.recurringAccounts,
    queryFn: () => FinanceService.listRecurringAccounts(),
  });

export function useSaveTransactionMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: SaveTransactionDTO) =>
      FinanceService.saveTransaction(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: financeKeys.transactions });
    },
  });
}

export function useMarkTransactionPaidMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      transactionId,
      paidDate,
    }: {
      transactionId: string;
      paidDate?: number;
    }) => FinanceService.markTransactionPaid(transactionId, paidDate),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: financeKeys.transactions });
    },
  });
}

export function useUnmarkTransactionPaidMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (transactionId: string) =>
      FinanceService.unmarkTransactionPaid(transactionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: financeKeys.transactions });
    },
  });
}

export function useDeleteTransactionMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (transactionId: string) =>
      FinanceService.deleteTransaction(transactionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: financeKeys.transactions });
    },
  });
}

export function useSaveFinanceSubcategoryMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: SaveFinanceSubcategoryDTO) =>
      FinanceService.saveSubcategory(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: financeKeys.subcategories });
    },
  });
}

export function useDeleteFinanceSubcategoryMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (subcategoryId: string) =>
      FinanceService.deleteSubcategory(subcategoryId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: financeKeys.subcategories });
    },
  });
}

export function useSaveFinanceAccountMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: SaveFinanceAccountDTO) => FinanceService.saveAccount(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: financeKeys.accounts });
    },
  });
}

export function useDeleteFinanceAccountMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (accountId: string) => FinanceService.deleteAccount(accountId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: financeKeys.accounts });
    },
  });
}

export function useSaveAsaasSettingsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: SaveAsaasSettingsDTO) =>
      FinanceService.saveAsaasSettings(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: financeKeys.asaasSettings });
    },
  });
}

/** Importa as entradas do extrato Asaas — invalida `transactions` pra refletir os lançamentos criados. */
export function useImportAsaasTransactionsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto?: ImportAsaasTransactionsDTO) =>
      FinanceService.importAsaasTransactions(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: financeKeys.transactions });
    },
  });
}

/** Pode criar a subcategoria "MRR"/"TCV" sob demanda no servidor — invalida a lista pra refletir isso. */
export function usePullCompanyContractMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (companyId: string) =>
      FinanceService.getCompanyContractSummary(companyId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: financeKeys.subcategories });
    },
  });
}

export function useSaveFinanceGeneralSettingsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: SaveFinanceGeneralSettingsDTO) =>
      FinanceService.saveFinanceSettings(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: financeKeys.generalSettings });
    },
  });
}

export function useSaveProLaboreSettingsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: SaveProLaboreSettingsDTO) =>
      FinanceService.saveProLaboreSettings(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: financeKeys.proLaboreSettings,
      });
    },
  });
}

/** Salvar um cadastro gera lançamentos na hora — invalida também `transactions`. */
export function useSaveRecurringAccountMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: SaveFinanceRecurringAccountDTO) =>
      FinanceService.saveRecurringAccount(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: financeKeys.recurringAccounts,
      });
      queryClient.invalidateQueries({ queryKey: financeKeys.transactions });
    },
  });
}

export function useDeleteRecurringAccountMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (recurringAccountId: string) =>
      FinanceService.deleteRecurringAccount(recurringAccountId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: financeKeys.recurringAccounts,
      });
      queryClient.invalidateQueries({ queryKey: financeKeys.transactions });
    },
  });
}
