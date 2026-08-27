import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import type { SaveCompanyOperationalDTO } from 'frontend-shared/models/company-operational.model';
import type {
  Company,
  SaveCompanyDTO,
} from 'frontend-shared/models/company.model';

import type { CompanyListFilters } from '@/services/company.service';
import CompanyService from '@/services/company.service';

const COMPANIES_PAGE_SIZE = 30;

export const companyKeys = {
  all: ['companies'] as const,
  lists: () => [...companyKeys.all, 'list'] as const,
  detail: (companyId: string) =>
    [...companyKeys.all, 'detail', companyId] as const,
  auditLogs: (companyId: string) =>
    [...companyKeys.all, 'auditLogs', companyId] as const,
  workspaceAuditLogs: (companyIds: string[]) =>
    [...companyKeys.all, 'workspaceAuditLogs', companyIds] as const,
  operationalRecord: (companyId: string) =>
    [...companyKeys.all, 'operationalRecord', companyId] as const,
};

export const companiesQueryOptions = () =>
  queryOptions({
    queryKey: companyKeys.lists(),
    queryFn: () => CompanyService.listCompanies(),
    staleTime: 5 * 60_000,
  });

/**
 * Lista paginada, usada só pela tela de gestão de Companies. `companiesQueryOptions`
 * acima (lista completa) continua sendo o lookup usado por filtro de workspace,
 * seletores em financeiro/library etc — não migrar esses consumidores pra cá.
 */
export const companiesInfiniteQueryOptions = (filters: CompanyListFilters) =>
  infiniteQueryOptions({
    queryKey: [...companyKeys.lists(), 'infinite', filters] as const,
    queryFn: ({ pageParam }) =>
      CompanyService.listCompaniesPage({
        cursor: pageParam,
        limit: COMPANIES_PAGE_SIZE,
        filters,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: 60_000,
  });

export const companyDetailQueryOptions = (companyId: string) =>
  queryOptions({
    queryKey: companyKeys.detail(companyId),
    queryFn: () => CompanyService.getCompany(companyId),
  });

export const auditLogsQueryOptions = (companyId: string) =>
  queryOptions({
    queryKey: companyKeys.auditLogs(companyId),
    queryFn: () => CompanyService.listAuditLogs(companyId),
  });

const WORKSPACE_AUDIT_LOGS_PAGE_SIZE = 50;

export const workspaceAuditLogsInfiniteQueryOptions = (companyIds: string[]) =>
  infiniteQueryOptions({
    queryKey: companyKeys.workspaceAuditLogs(companyIds),
    queryFn: ({ pageParam }) =>
      CompanyService.listWorkspaceAuditLogsPage({
        cursor: pageParam,
        limit: WORKSPACE_AUDIT_LOGS_PAGE_SIZE,
        filters: companyIds.length > 0 ? { companyIds } : undefined,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: 60_000,
  });

export const operationalRecordQueryOptions = (companyId: string) =>
  queryOptions({
    queryKey: companyKeys.operationalRecord(companyId),
    queryFn: () => CompanyService.getOperationalRecord(companyId),
  });

export function useSaveOperationalRecordMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: SaveCompanyOperationalDTO) =>
      CompanyService.saveOperationalRecord(data),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: companyKeys.operationalRecord(variables.companyId),
      });
    },
  });
}

export function useSaveCompanyMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: SaveCompanyDTO) => CompanyService.saveCompany(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: companyKeys.all });
    },
  });
}

export function useDeleteCompanyMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (companyId: string) => CompanyService.deleteCompany(companyId),
    onMutate: async (companyId) => {
      await queryClient.cancelQueries({ queryKey: companyKeys.lists() });
      const previous = queryClient.getQueryData<Company[]>(companyKeys.lists());
      queryClient.setQueryData<Company[]>(companyKeys.lists(), (old) =>
        old?.filter((c) => c.companyId !== companyId),
      );
      return { previous };
    },
    onError: (_err, _companyId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(companyKeys.lists(), context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: companyKeys.all });
    },
  });
}
