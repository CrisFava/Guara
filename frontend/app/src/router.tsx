import type { QueryClient } from '@tanstack/react-query';
import { createRouter as createTanStackRouter } from '@tanstack/react-router';
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query';
import { RoutePending } from 'frontend-shared/components/route-pending.component';
import type { CustomClaims } from 'frontend-shared/types/custom-claims.type';
import { createQueryClient } from 'frontend-shared/utils/queryClient.util';

import { routeTree } from './routeTree.gen';

export interface RouterContext {
  sessionUser: CustomClaims | null;
  queryClient: QueryClient;
}

export function getRouter() {
  const queryClient = createQueryClient();

  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: false,
    defaultPendingComponent: RoutePending,
    context: {
      sessionUser: null,
      queryClient,
    } satisfies RouterContext,
  });

  setupRouterSsrQueryIntegration({ router, queryClient });

  return router;
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
