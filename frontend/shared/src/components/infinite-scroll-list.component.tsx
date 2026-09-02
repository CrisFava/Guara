import { Fragment } from 'react';
import type { ReactNode } from 'react';

import { useFillViewportHeight } from '../hooks/use-fill-viewport-height.hook';
import { useInfiniteScrollSentinel } from '../hooks/use-infinite-scroll-sentinel.hook';
import { InfiniteScrollStatus } from './infinite-scroll-status.component';

export interface InfiniteScrollListColumn<T> {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  headerClassName?: string;
  cellClassName?: string | ((row: T) => string);
}

export interface InfiniteScrollListProps<T> {
  columns: InfiniteScrollListColumn<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  onRowClick?: (row: T) => void;
  /** Retorne um nó pra substituir a `<tr>` padrão de uma linha (ex: modo de edição inline); `null`/`undefined` mantém a linha padrão. */
  renderRowOverride?: (row: T) => ReactNode | null;
  /** Uma `<tr>` extra renderizada antes das linhas de `rows` (ex: rascunho de item novo). */
  prependRow?: ReactNode;
  emptyState?: ReactNode;
  isLoading?: boolean;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  fetchNextPage?: () => void;
  error?: unknown;
  onRetry?: () => void;
}

const noop = () => {};

/**
 * Tabela genérica com scroll infinito: aciona `fetchNextPage` quando o rodapé
 * entra na viewport. `renderRowOverride`/`prependRow` cobrem edição inline e
 * linhas de rascunho sem este componente precisar saber que isso existe.
 */
export function InfiniteScrollList<T>({
  columns,
  rows,
  getRowId,
  onRowClick,
  renderRowOverride,
  prependRow,
  emptyState,
  isLoading = false,
  hasNextPage = false,
  isFetchingNextPage = false,
  fetchNextPage = noop,
  error,
  onRetry,
}: InfiniteScrollListProps<T>) {
  const { sentinelRef } = useInfiniteScrollSentinel({
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  });
  const { ref: heightRef, height } = useFillViewportHeight<HTMLDivElement>();

  const showEmptyState =
    !isLoading && !error && rows.length === 0 && !prependRow && emptyState;

  return (
    <div
      ref={heightRef}
      style={{ maxHeight: height }}
      className="overflow-y-auto overflow-x-auto rounded-xl border border-border"
    >
      <table className="w-full">
        <thead className="sticky top-0 z-10">
          <tr className="border-b border-border bg-card">
            {columns.map((column) => (
              <th
                key={column.key}
                className={`px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-text-sub ${column.headerClassName ?? ''}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border bg-card">
          {prependRow}
          {showEmptyState && (
            <tr>
              <td colSpan={columns.length}>{emptyState}</td>
            </tr>
          )}
          {rows.map((row) => {
            const overridden = renderRowOverride?.(row);
            if (overridden !== null && overridden !== undefined) {
              return <Fragment key={getRowId(row)}>{overridden}</Fragment>;
            }
            return (
              <tr
                key={getRowId(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={
                  onRowClick ? 'cursor-pointer transition-colors hover:bg-bg/40' : undefined
                }
              >
                {columns.map((column) => {
                  const extraCellClassName =
                    typeof column.cellClassName === 'function'
                      ? column.cellClassName(row)
                      : column.cellClassName;
                  return (
                    <td key={column.key} className={`px-4 py-3 ${extraCellClassName ?? ''}`}>
                      {column.render(row)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
          <tr ref={sentinelRef}>
            <td colSpan={columns.length}>
              <InfiniteScrollStatus
                isLoading={isLoading}
                isFetchingNextPage={isFetchingNextPage}
                hasNextPage={hasNextPage}
                error={error}
                onRetry={onRetry}
                hasItems={rows.length > 0}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
