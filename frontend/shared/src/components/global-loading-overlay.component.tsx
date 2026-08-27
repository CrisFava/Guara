import { useIsFetching } from '@tanstack/react-query';
import { FaSpinner } from 'react-icons/fa';

import { useAuth } from '../contexts/auth.context';

// Tela cheia reservada pro bootstrap de sessão (carregar o perfil do
// usuário) e pro dashboard — as demais listas mostram loading inline via
// InfiniteScrollList/InfiniteScrollGrid, não este overlay. Uma query opta
// por disparar este overlay marcando `meta: { globalLoader: true }` (mesmo
// padrão de `meta.silentOnUnauthenticated` em queryClient.util.ts).
export function GlobalLoadingOverlay() {
  const { isLoadingProfile } = useAuth();
  const isDashboardFetching =
    useIsFetching({
      predicate: (query) => query.meta?.globalLoader === true,
    }) > 0;

  if (!isLoadingProfile && !isDashboardFetching) {return null;}

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Carregando"
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-bg/40 backdrop-blur-[1px]"
    >
      <FaSpinner size={32} className="animate-spin text-primary" />
    </div>
  );
}
