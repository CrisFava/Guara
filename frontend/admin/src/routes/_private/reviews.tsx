import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { RefreshButton } from 'frontend-shared/components/refresh-button.component';
import { useMemo, useState } from 'react';

import { ConfirmDeleteModal } from '@/components/layout/confirm-delete-modal.component';
import { ReviewsTable } from '@/components/reviews/reviews-table.component';
import { AdminPageContainer } from '@/components/ui/page-container.component';
import { Tabs } from '@/components/ui/tabs.component';
import type { Review } from '@/models/review.model';
import {
  reviewsInfiniteQueryOptions,
  useDeleteReviewMutation,
} from '@/queries/review.queries';
import type { RouteAccessLevel } from '@/types/route-access.type';
import { checkRouteAccess } from '@/utils/checkRouteAccess.util';

const ROUTE_ACCESS: RouteAccessLevel = {
  minAccessLevel: 'admin',
  permissions: ['manage-reviews'],
};

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export const Route = createFileRoute('/_private/reviews')({
  ssr: false,
  beforeLoad: ({ context }) => {
    if (!checkRouteAccess(context.sessionUser, ROUTE_ACCESS)) {
      throw redirect({ to: '/unauthorized' });
    }
  },
  loader: ({ context }) => {
    // Não bloqueia a navegação — só aquece o cache da primeira página.
    void context.queryClient.prefetchInfiniteQuery(reviewsInfiniteQueryOptions());
  },
  component: ReviewsPage,
});

function ReviewsPage() {
  const {
    data,
    isPending,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    error,
    refetch,
  } = useInfiniteQuery(reviewsInfiniteQueryOptions());
  const [tab, setTab] = useState('week');
  const [deletingReview, setDeletingReview] = useState<Review | null>(null);
  // Date.now() é impuro pra chamar direto na renderização — captura o corte
  // uma vez, via inicializador preguiçoso do useState.
  const [weekCutoff] = useState(() => Date.now() - SEVEN_DAYS_MS);
  const deleteReview = useDeleteReviewMutation();

  const reviews = useMemo(
    () => data?.pages.flatMap((page) => page.items) ?? [],
    [data],
  );

  // "Esta semana" filtra as páginas já carregadas — não é um filtro server-side (ver reviewsInfiniteQueryOptions).
  const thisWeek = reviews.filter((r) => r.createdAt >= weekCutoff);

  const handleDeleteConfirm = async () => {
    if (!deletingReview) {
      return;
    }
    await deleteReview.mutateAsync(deletingReview.reviewId);
    setDeletingReview(null);
  };

  return (
    <AdminPageContainer>
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-text sm:text-4xl">
            Avaliações
          </h1>
          <p className="mt-2 text-[13px] text-text-sub sm:text-[14px]">
            Feedback semanal das empresas clientes.
          </p>
        </div>
        <RefreshButton
          onRefresh={() => refetch()}
          isRefreshing={isFetching && !isFetchingNextPage}
          className="shrink-0"
        />
      </div>

      <div className="mb-4">
        <Tabs
          tabs={[
            { id: 'week', label: 'Esta semana' },
            { id: 'history', label: 'Histórico' },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      <ReviewsTable
        reviews={tab === 'week' ? thisWeek : reviews}
        onDelete={setDeletingReview}
        isLoading={isPending}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        error={error}
        onRetry={() => refetch()}
      />

      {deletingReview && (
        <ConfirmDeleteModal
          title="Excluir avaliação"
          description={`Tem certeza que deseja excluir a avaliação de "${deletingReview.companyName}"? Esta ação não pode ser desfeita.`}
          isDeleting={deleteReview.isPending}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeletingReview(null)}
        />
      )}
    </AdminPageContainer>
  );
}
