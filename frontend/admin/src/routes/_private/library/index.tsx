import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { RefreshButton } from 'frontend-shared/components/refresh-button.component';
import { useDebouncedValue } from 'frontend-shared/hooks/use-debounced-value.hook';
import { useMemo, useState } from 'react';
import { MdAdd } from 'react-icons/md';

import { CreateGuideModal } from '@/components/library/create-modal.component';
import { GuidesTable } from '@/components/library/table.component';
import { ListToolbar } from '@/components/ui/list-toolbar.component';
import { AdminPageContainer } from '@/components/ui/page-container.component';
import { guidesInfiniteQueryOptions } from '@/queries/library.queries';

export const Route = createFileRoute('/_private/library/')({
  ssr: false,
  loader: ({ context }) => {
    // Não bloqueia a navegação — só aquece o cache da primeira página.
    void context.queryClient.prefetchInfiniteQuery(
      guidesInfiniteQueryOptions({}),
    );
  },
  component: LibraryGuides,
});

function LibraryGuides() {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [showCreateModal, setShowCreateModal] = useState(false);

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
    guidesInfiniteQueryOptions({ search: debouncedSearch.trim() || undefined }),
  );

  const guides = useMemo(
    () => data?.pages.flatMap((page) => page.items) ?? [],
    [data],
  );

  return (
    <AdminPageContainer>
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-text sm:text-4xl">
            Guias de Conteúdo
          </h1>
          <p className="mt-2 text-[13px] text-text-sub sm:text-[14px]">
            Modelos reutilizáveis para criação de conteúdo.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <RefreshButton
            onRefresh={() => refetch()}
            isRefreshing={isFetching && !isFetchingNextPage}
          />
          <button
            onClick={() => setShowCreateModal(true)}
            className="btn-primary px-4 py-2.5"
          >
            <MdAdd size={18} />
            Novo guia
          </button>
        </div>
      </div>

      <ListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por nome ou tag..."
      />

      <GuidesTable
        guides={guides}
        isLoading={isPending}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        error={error}
        onRetry={() => refetch()}
      />

      {showCreateModal && (
        <CreateGuideModal onClose={() => setShowCreateModal(false)} />
      )}
    </AdminPageContainer>
  );
}
