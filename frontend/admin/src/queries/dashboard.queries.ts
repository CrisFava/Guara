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
  });
