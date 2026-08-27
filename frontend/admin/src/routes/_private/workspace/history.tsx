import { useInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { RefreshButton } from 'frontend-shared/components/refresh-button.component';
import type { AuditAction } from 'frontend-shared/models/audit.model';
import { useMemo, useState } from 'react';

import { AdminPageContainer } from '@/components/ui/page-container.component';
import { ActivityTimeline } from '@/components/workspace/history/activity-timeline.component';
import { DeliveriesList } from '@/components/workspace/history/deliveries-list.component';
import { useWorkspaceFilter } from '@/hooks/use-workspace-filter.hook';
import {
  companiesQueryOptions,
  workspaceAuditLogsInfiniteQueryOptions,
} from '@/queries/company.queries';
import { taskCategoriesQueryOptions } from '@/queries/task-category.queries';
import { deliveriesInfiniteQueryOptions } from '@/queries/task.queries';

type HistoryView = 'activity' | 'deliveries';
type ActivityKind = 'all' | 'tasks' | 'members';

const VIEW_OPTIONS: { value: HistoryView; label: string }[] = [
  { value: 'activity', label: 'Atividade' },
  { value: 'deliveries', label: 'Entregas' },
];

const KIND_OPTIONS: { value: ActivityKind; label: string }[] = [
  { value: 'all', label: 'Tudo' },
  { value: 'tasks', label: 'Tarefas' },
  { value: 'members', label: 'Membros' },
];

function matchesKind(action: AuditAction, kind: ActivityKind): boolean {
  if (kind === 'all') {
    return true;
  }
  return kind === 'tasks'
    ? action.startsWith('task_')
    : action.startsWith('member_');
}

export const Route = createFileRoute('/_private/workspace/history')({
  ssr: false,
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(companiesQueryOptions()),
      context.queryClient.ensureQueryData({
        ...taskCategoriesQueryOptions(),
        revalidateIfStale: true,
      }),
    ]),
  component: WorkspaceHistory,
});

function WorkspaceHistory() {
  const { selectedCompanyIds, isSingleClient, singleClient } =
    useWorkspaceFilter();
  const { data: companies } = useSuspenseQuery(companiesQueryOptions());
  const { data: categories } = useSuspenseQuery(taskCategoriesQueryOptions());

  const categoryMap = Object.fromEntries(
    categories.map((c) => [c.categoryId, c]),
  );
  const companyMap = Object.fromEntries(companies.map((c) => [c.companyId, c]));

  const [view, setView] = useState<HistoryView>('activity');
  const [kind, setKind] = useState<ActivityKind>('all');

  const {
    data: logsData,
    isPending: isLoadingLogs,
    isFetching: isFetchingLogs,
    isFetchingNextPage: isFetchingNextLogs,
    hasNextPage: hasNextLogs,
    fetchNextPage: fetchNextLogs,
    error: logsError,
    refetch: refetchLogs,
  } = useInfiniteQuery(workspaceAuditLogsInfiniteQueryOptions(selectedCompanyIds));

  const {
    data: deliveriesData,
    isPending: isLoadingDeliveries,
    isFetching: isFetchingDeliveries,
    isFetchingNextPage: isFetchingNextDeliveries,
    hasNextPage: hasNextDeliveries,
    fetchNextPage: fetchNextDeliveries,
    error: deliveriesError,
    refetch: refetchDeliveries,
  } = useInfiniteQuery(
    deliveriesInfiniteQueryOptions({
      companyIds: selectedCompanyIds.length > 0 ? selectedCompanyIds : undefined,
    }),
  );

  const logs = useMemo(
    () => logsData?.pages.flatMap((page) => page.items) ?? [],
    [logsData],
  );
  const deliveredTasks = useMemo(
    () => deliveriesData?.pages.flatMap((page) => page.items) ?? [],
    [deliveriesData],
  );

  const filteredLogs = useMemo(
    () => logs.filter((log) => matchesKind(log.action, kind)),
    [logs, kind],
  );

  const subheading = isSingleClient
    ? `Histórico de ${singleClient?.displayName}`
    : selectedCompanyIds.length > 1
      ? `Histórico de ${selectedCompanyIds.length} clientes selecionados`
      : 'Histórico de todos os clientes';

  return (
    <AdminPageContainer>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-text sm:text-3xl">
            Histórico
          </h2>
          <p className="mt-2 text-[13px] text-text-sub">{subheading}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="flex rounded-lg border border-border bg-card p-0.5">
            {VIEW_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setView(option.value)}
                className={`rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors ${
                  view === option.value
                    ? 'bg-orange/10 text-orange'
                    : 'text-text-sub hover:text-text'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <RefreshButton
            onRefresh={() => {
              refetchLogs();
              refetchDeliveries();
            }}
            isRefreshing={
              (isFetchingLogs && !isFetchingNextLogs) ||
              (isFetchingDeliveries && !isFetchingNextDeliveries)
            }
          />
        </div>
      </div>

      {view === 'activity' ? (
        <>
          <div className="mb-5 flex gap-1.5">
            {KIND_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setKind(option.value)}
                className={`rounded-full border px-3 py-1 text-[11px] font-medium transition-colors ${
                  kind === option.value
                    ? 'border-orange/40 bg-orange/10 text-orange'
                    : 'border-border text-text-sub hover:text-text'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <ActivityTimeline
            logs={filteredLogs}
            companyMap={companyMap}
            isLoading={isLoadingLogs}
            hasNextPage={hasNextLogs}
            isFetchingNextPage={isFetchingNextLogs}
            fetchNextPage={fetchNextLogs}
            error={logsError}
            onRetry={() => refetchLogs()}
          />
        </>
      ) : (
        <DeliveriesList
          tasks={deliveredTasks}
          companyMap={companyMap}
          categoryMap={categoryMap}
          isLoading={isLoadingDeliveries}
          hasNextPage={hasNextDeliveries}
          isFetchingNextPage={isFetchingNextDeliveries}
          fetchNextPage={fetchNextDeliveries}
          error={deliveriesError}
          onRetry={() => refetchDeliveries()}
        />
      )}
    </AdminPageContainer>
  );
}
