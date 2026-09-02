import type { InfiniteScrollListColumn } from 'frontend-shared/components/infinite-scroll-list.component';
import { InfiniteScrollList } from 'frontend-shared/components/infinite-scroll-list.component';
import { formatDateLong } from 'frontend-shared/formatters/formatDate';
import {
  MdDeleteOutline,
  MdOutlineReviews,
  MdStar,
  MdStarBorder,
} from 'react-icons/md';

import type { Review } from '@/models/review.model';

interface ReviewsTableProps {
  reviews: Review[];
  onDelete: (review: Review) => void;
  isLoading?: boolean;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  fetchNextPage?: () => void;
  error?: unknown;
  onRetry?: () => void;
}

function Stars({ stars }: { stars: number }) {
  return (
    <div className="flex gap-0.5 text-orange">
      {[1, 2, 3, 4, 5].map((star) =>
        star <= stars ? (
          <MdStar key={star} size={16} />
        ) : (
          <MdStarBorder key={star} size={16} />
        ),
      )}
    </div>
  );
}

export function ReviewsTable({
  reviews,
  onDelete,
  isLoading,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  error,
  onRetry,
}: ReviewsTableProps) {
  const columns: InfiniteScrollListColumn<Review>[] = [
    {
      key: 'companyName',
      header: 'Empresa',
      render: (review) => (
        <span className="text-[13px] font-semibold text-text">
          {review.companyName}
        </span>
      ),
    },
    {
      key: 'submitterName',
      header: 'Avaliador',
      render: (review) => (
        <span className="text-[13px] text-text-sub">
          {review.anonymous ? 'Anônimo' : review.submitterName}
        </span>
      ),
    },
    {
      key: 'stars',
      header: 'Estrelas',
      render: (review) => <Stars stars={review.stars} />,
    },
    {
      key: 'comment',
      header: 'Comentário',
      render: (review) => (
        <span className="text-[13px] text-text-sub">
          {review.comment ?? '—'}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Data',
      render: (review) => (
        <span className="text-[13px] text-text-sub">
          {formatDateLong(review.createdAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      render: (review) => (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onDelete(review)}
            title="Excluir avaliação"
            className="flex h-7 w-7 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
          >
            <MdDeleteOutline size={16} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <InfiniteScrollList
      columns={columns}
      rows={reviews}
      getRowId={(review) => review.reviewId}
      emptyState={
        <div className="flex flex-col items-center gap-2 py-16">
          <MdOutlineReviews size={28} className="text-text-muted" />
          <p className="text-[13px] text-text-muted">
            Nenhuma avaliação por aqui.
          </p>
        </div>
      }
      isLoading={isLoading}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      fetchNextPage={fetchNextPage}
      error={error}
      onRetry={onRetry}
    />
  );
}
