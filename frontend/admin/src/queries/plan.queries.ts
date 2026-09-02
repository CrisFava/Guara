import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';

import type { SavePlanDTO } from '@/models/plan.model';
import type { PlanListFilters } from '@/services/plan.service';
import PlanService from '@/services/plan.service';

const PLANS_PAGE_SIZE = 30;

export const planKeys = {
  all: ['plans'] as const,
  lists: () => [...planKeys.all, 'list'] as const,
};

export const plansQueryOptions = () =>
  queryOptions({
    queryKey: planKeys.lists(),
    queryFn: () => PlanService.listPlans(),
  });

/** Página da listagem de planos (infinite scroll). `plansQueryOptions` acima continua servindo como fallback/lookup de conjunto completo. */
export const plansInfiniteQueryOptions = (filters: PlanListFilters) =>
  infiniteQueryOptions({
    queryKey: [...planKeys.lists(), 'infinite', filters] as const,
    queryFn: ({ pageParam }) =>
      PlanService.listPlansPage({
        cursor: pageParam,
        limit: PLANS_PAGE_SIZE,
        filters,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: 60_000,
  });

export function useSavePlanMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: SavePlanDTO) => PlanService.savePlan(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: planKeys.all });
    },
  });
}

export function useDeletePlanMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (planId: string) => PlanService.deletePlan(planId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: planKeys.all });
    },
  });
}
