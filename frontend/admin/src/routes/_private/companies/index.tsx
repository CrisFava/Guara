import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { RefreshButton } from 'frontend-shared/components/refresh-button.component';
import { useDebouncedValue } from 'frontend-shared/hooks/use-debounced-value.hook';
import { useState } from 'react';
import { MdAdd } from 'react-icons/md';

import { CreateCompanyModal } from '@/components/companies/modal.component';
import { CompaniesTable } from '@/components/companies/table.component';
import type { ListFilterOption } from '@/components/ui/list-toolbar.component';
import { ListToolbar } from '@/components/ui/list-toolbar.component';
import { AdminPageContainer } from '@/components/ui/page-container.component';
import { adminsQueryOptions } from '@/queries/admin.queries';
import {
  companiesInfiniteQueryOptions,
  companyKeys,
} from '@/queries/company.queries';
import { contractedServicesQueryOptions } from '@/queries/contracted-service.queries';
import type { RouteAccessLevel } from '@/types/route-access.type';
import { checkRouteAccess } from '@/utils/checkRouteAccess.util';

const ROUTE_ACCESS: RouteAccessLevel = {
  minAccessLevel: 'admin',
  permissions: ['manage-clients'],
};

type CompaniesStageFilter = 'todos' | 'inativos';

const STAGE_FILTER_OPTIONS: ListFilterOption<CompaniesStageFilter>[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'inativos', label: 'Inativos' },
];

interface CompaniesSearchParams {
  filter?: CompaniesStageFilter;
}

export const Route = createFileRoute('/_private/companies/')({
  ssr: false,
  validateSearch: (search): CompaniesSearchParams => ({
    filter: search.filter === 'inativos' ? 'inativos' : undefined,
  }),
  beforeLoad: ({ context }) => {
    if (!checkRouteAccess(context.sessionUser, ROUTE_ACCESS)) {
      throw redirect({ to: '/unauthorized' });
    }
  },
  loader: ({ context }) => {
    // Não bloqueia a navegação — só aquece o cache da primeira página, como
    // melhor esforço (a lista mostra seu próprio spinner enquanto carrega).
    void context.queryClient.prefetchInfiniteQuery(
      companiesInfiniteQueryOptions({ stage: 'todos' }),
    );
    return Promise.all([
      context.queryClient.ensureQueryData(adminsQueryOptions()),
      context.queryClient.ensureQueryData(contractedServicesQueryOptions()),
    ]);
  },
  component: AdminCompanies,
});

function AdminCompanies() {
  const { filter } = Route.useSearch();
  const activeFilter = filter ?? 'todos';
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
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
    companiesInfiniteQueryOptions({
      stage: activeFilter,
      search: debouncedSearch.trim() || undefined,
    }),
  );

  const companies = data?.pages.flatMap((page) => page.items) ?? [];

  const handleSaved = () => {
    setShowModal(false);
    queryClient.invalidateQueries({ queryKey: companyKeys.all });
  };

  return (
    <AdminPageContainer>
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-text sm:text-4xl">
            Clientes
          </h1>
          <p className="mt-2 text-[13px] text-text-sub sm:text-[14px]">
            Base central de clientes
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <RefreshButton
            onRefresh={() => refetch()}
            isRefreshing={isFetching && !isFetchingNextPage}
          />
          <button
            onClick={() => setShowModal(true)}
            className="btn-primary px-4 py-2.5"
          >
            <MdAdd size={18} />
            Novo cliente
          </button>
        </div>
      </div>

      <ListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por nome, empresa, e-mail..."
        filterOptions={STAGE_FILTER_OPTIONS}
        filterValue={activeFilter}
        onFilterChange={(value) =>
          navigate({
            search: { filter: value === 'todos' ? undefined : value },
            replace: true,
          })
        }
      />

      <CompaniesTable
        companies={companies}
        isLoading={isPending}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        error={error}
        onRetry={() => refetch()}
      />

      {showModal && (
        <CreateCompanyModal
          onClose={() => setShowModal(false)}
          onSaved={handleSaved}
        />
      )}
    </AdminPageContainer>
  );
}
