import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  RealEstateStatus,
  SaveRealEstateDTO,
} from 'frontend-shared/models/real-estate.model';

import type { RealEstateListFilters } from '@/services/real-estate.service';
import RealEstateService from '@/services/real-estate.service';
import type { ImportRealEstateRow } from '@/utils/real-estate-spreadsheet';

const REAL_ESTATE_PAGE_SIZE = 30;

export const realEstateKeys = {
  all: ['real-estate'] as const,
  list: (companyId: string) =>
    [...realEstateKeys.all, 'list', companyId] as const,
};

/** Lista completa — usada pela tela de detalhe (lookup no cache) e por qualquer outro lugar que precise do conjunto inteiro. */
export const realEstateQueryOptions = (companyId: string) =>
  queryOptions({
    queryKey: realEstateKeys.list(companyId),
    queryFn: () => RealEstateService.listRealEstate(companyId),
  });

/** Página da listagem de imóveis (infinite scroll). */
export const realEstateInfiniteQueryOptions = (
  companyId: string,
  filters: RealEstateListFilters,
) =>
  infiniteQueryOptions({
    queryKey: [...realEstateKeys.list(companyId), 'infinite', filters] as const,
    queryFn: ({ pageParam }) =>
      RealEstateService.listRealEstatePage(companyId, {
        cursor: pageParam,
        limit: REAL_ESTATE_PAGE_SIZE,
        filters,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: 60_000,
  });

export function useSaveRealEstateMutation(companyId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: SaveRealEstateDTO) =>
      RealEstateService.saveRealEstate(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: realEstateKeys.list(companyId),
      });
    },
  });
}

export function useDeleteRealEstateMutation(companyId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (realEstateId: string) =>
      RealEstateService.deleteRealEstate(companyId, realEstateId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: realEstateKeys.list(companyId),
      });
    },
  });
}

export function useImportRealEstateMutation(companyId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (rows: ImportRealEstateRow[]) =>
      RealEstateService.importRealEstate(companyId, rows),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: realEstateKeys.list(companyId),
      });
    },
  });
}

export function useExportRealEstateMutation(companyId: string) {
  return useMutation({
    mutationFn: () => RealEstateService.exportRealEstate(companyId),
  });
}

export function useUpdateRealEstateStatusMutation(companyId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      realEstateId,
      status,
    }: {
      realEstateId: string;
      status: RealEstateStatus;
    }) =>
      RealEstateService.updateRealEstateStatus(companyId, realEstateId, status),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: realEstateKeys.list(companyId),
      });
    },
  });
}
