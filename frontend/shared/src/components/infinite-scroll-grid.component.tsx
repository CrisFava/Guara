import { Fragment } from 'react';
import type { ReactNode } from 'react';

import { useFillViewportHeight } from '../hooks/use-fill-viewport-height.hook';
import { useInfiniteScrollSentinel } from '../hooks/use-infinite-scroll-sentinel.hook';
import { InfiniteScrollStatus } from './infinite-scroll-status.component';

export interface InfiniteScrollGridProps<T> {
  items: T[];
  getItemId: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  emptyState?: ReactNode;
  /** Classes do container dos itens (grid/flex) — este componente não impõe layout. */
  className?: string;
  isLoading?: boolean;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  fetchNextPage?: () => void;
  error?: unknown;
  onRetry?: () => void;
}

const noop = () => {};

/** Grid/lista de cards com scroll infinito — mesma mecânica de `InfiniteScrollList`, sem impor marcação de tabela. */
export function InfiniteScrollGrid<T>({
  items,
  getItemId,
  renderItem,
  emptyState,
  className = '',
  isLoading = false,
  hasNextPage = false,
  isFetchingNextPage = false,
  fetchNextPage = noop,
  error,
  onRetry,
}: InfiniteScrollGridProps<T>) {
  const { sentinelRef } = useInfiniteScrollSentinel({
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  });
  const { ref: heightRef, height } = useFillViewportHeight<HTMLDivElement>();

  if (!isLoading && !error && items.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <div ref={heightRef} style={{ maxHeight: height }} className="overflow-y-auto">
      <div className={className}>
        {items.map((item) => (
          <Fragment key={getItemId(item)}>{renderItem(item)}</Fragment>
        ))}
      </div>
      <div ref={sentinelRef}>
        <InfiniteScrollStatus
          isLoading={isLoading}
          isFetchingNextPage={isFetchingNextPage}
          hasNextPage={hasNextPage}
          error={error}
          onRetry={onRetry}
          hasItems={items.length > 0}
        />
      </div>
    </div>
  );
}
