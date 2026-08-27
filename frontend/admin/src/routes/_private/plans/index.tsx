import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { RefreshButton } from 'frontend-shared/components/refresh-button.component';
import { useDebouncedValue } from 'frontend-shared/hooks/use-debounced-value.hook';
import { useMemo, useState } from 'react';
import { MdAdd } from 'react-icons/md';

import { PlanModal } from '@/components/plans/plan-modal.component';
import { PlansTable } from '@/components/plans/plans-table.component';
import { ListToolbar } from '@/components/ui/list-toolbar.component';
import { AdminPageContainer } from '@/components/ui/page-container.component';
import type { Plan } from '@/models/plan.model';
import { plansInfiniteQueryOptions } from '@/queries/plan.queries';

export const Route = createFileRoute('/_private/plans/')({
  ssr: false,
  loader: ({ context }) => {
    // Não bloqueia a navegação — só aquece o cache da primeira página.
    void context.queryClient.prefetchInfiniteQuery(
      plansInfiniteQueryOptions({}),
    );
  },
  component: PlansPage,
});

function PlansPage() {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [selectedPlan, setSelectedPlan] = useState<Plan | undefined>(undefined);
  const [showModal, setShowModal] = useState(false);

  const {
    data,
    isPending,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    error,
    refetch,
  } = useInfiniteQuery(
    plansInfiniteQueryOptions({ search: debouncedSearch.trim() || undefined }),
  );

  const plans = useMemo(
    () => data?.pages.flatMap((page) => page.items) ?? [],
    [data],
  );

  const openNew = () => {
    setSelectedPlan(undefined);
    setShowModal(true);
  };

  const openPlan = (plan: Plan) => {
    setSelectedPlan(plan);
    setShowModal(true);
  };

  return (
    <AdminPageContainer>
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-text sm:text-4xl">
            Planos
          </h1>
          <p className="mt-2 text-[13px] text-text-sub sm:text-[14px]">
            Nome, cobrança, valor, funcionalidades e limite de tarefas de cada
            plano.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <RefreshButton
            onRefresh={() => refetch()}
            isRefreshing={isFetching && !isFetchingNextPage}
          />
          <button onClick={openNew} className="btn-primary px-4 py-2.5">
            <MdAdd size={18} />
            Novo plano
          </button>
        </div>
      </div>

      <ListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por nome..."
      />

      <PlansTable
        plans={plans}
        onSelect={openPlan}
        isLoading={isPending}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        error={error}
        onRetry={() => refetch()}
      />

      {showModal && (
        <PlanModal
          plan={selectedPlan}
          onClose={() => setShowModal(false)}
          onSaved={() => setShowModal(false)}
          onDeleted={() => setShowModal(false)}
        />
      )}
    </AdminPageContainer>
  );
}
