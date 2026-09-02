import { queryOptions } from '@tanstack/react-query';

import DashboardService from '@/services/dashboard.service';

export const dashboardKeys = {
  all: ['dashboard'] as const,
  attention: () => [...dashboardKeys.all, 'attention'] as const,
};

export const dashboardAttentionQueryOptions = () =>
  queryOptions({
    queryKey: dashboardKeys.attention(),
    queryFn: () => DashboardService.getDashboardAttention(),
    // Dispara o GlobalLoadingOverlay — dashboard é uma das duas exceções que
    // ainda usam tela cheia (a outra é o carregamento do perfil).
    meta: { globalLoader: true },
  });
