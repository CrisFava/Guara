import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { RefreshButton } from 'frontend-shared/components/refresh-button.component';
import { useDebouncedValue } from 'frontend-shared/hooks/use-debounced-value.hook';
import type { AdminProfile } from 'frontend-shared/models/admin.model';
import { useMemo, useState } from 'react';
import { MdAdd } from 'react-icons/md';

import { ConfirmDeleteModal } from '@/components/layout/confirm-delete-modal.component';
import { AdminModal } from '@/components/team/info-modal.component';
import { InviteAdminModal } from '@/components/team/invite-modal.component';
import { AdminsTable } from '@/components/team/table.component';
import { FormInput } from '@/components/ui/form-input.component';
import { AdminPageContainer } from '@/components/ui/page-container.component';
import {
  adminKeys,
  adminsInfiniteQueryOptions,
  useDeleteAdminMutation,
} from '@/queries/admin.queries';
import type { RouteAccessLevel } from '@/types/route-access.type';
import { checkRouteAccess } from '@/utils/checkRouteAccess.util';

const ROUTE_ACCESS: RouteAccessLevel = {
  minAccessLevel: 'owner',
  permissions: ['manage-team'],
};

export const Route = createFileRoute('/_private/team')({
  ssr: false,
  beforeLoad: ({ context }) => {
    if (!checkRouteAccess(context.sessionUser, ROUTE_ACCESS)) {
      throw redirect({ to: '/unauthorized' });
    }
  },
  loader: ({ context }) => {
    // Não bloqueia a navegação — só aquece o cache da primeira página.
    void context.queryClient.prefetchInfiniteQuery(
      adminsInfiniteQueryOptions({}),
    );
  },
  component: AdminTeam,
});

function AdminTeam() {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);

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
    adminsInfiniteQueryOptions({ search: debouncedSearch.trim() || undefined }),
  );
  const queryClient = useQueryClient();
  const deleteAdmin = useDeleteAdminMutation();

  const [showInvite, setShowInvite] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<AdminProfile | null>(null);
  const [deletingAdmin, setDeletingAdmin] = useState<AdminProfile | null>(null);

  const admins = useMemo(
    () => data?.pages.flatMap((page) => page.items) ?? [],
    [data],
  );

  const handleDeleteFromModal = () => {
    if (!editingAdmin) {
      return;
    }
    const admin = editingAdmin;
    setEditingAdmin(null);
    setDeletingAdmin(admin);
  };

  const handleDeleteConfirm = async () => {
    if (!deletingAdmin) {
      return;
    }
    await deleteAdmin.mutateAsync(deletingAdmin.uid);
    setDeletingAdmin(null);
  };

  const handleSaved = (updated: Partial<AdminProfile>) => {
    if (!editingAdmin) {
      return;
    }
    queryClient.setQueryData<AdminProfile[]>(adminKeys.lists(), (prev) =>
      prev?.map((u) => (u.uid === editingAdmin.uid ? { ...u, ...updated } : u)),
    );
    setEditingAdmin(null);
  };

  return (
    <AdminPageContainer>
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-text sm:text-4xl">
            Administradores
          </h1>
          <p className="mt-2 text-[13px] text-text-sub sm:text-[14px]">
            Gerenciamento de administradores do sistema
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <RefreshButton
            onRefresh={() => refetch()}
            isRefreshing={isFetching && !isFetchingNextPage}
          />
          <button
            onClick={() => setShowInvite(true)}
            className="btn-primary px-4 py-2.5"
          >
            <MdAdd size={18} />
            Convidar admin
          </button>
        </div>
      </div>

      <div className="mb-4">
        <FormInput
          label=""
          placeholder="Buscar por nome ou e-mail..."
          value={search}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            setSearch(e.target.value)
          }
        />
      </div>

      <AdminsTable
        admins={admins}
        onEdit={setEditingAdmin}
        isLoading={isPending}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        error={error}
        onRetry={() => refetch()}
      />

      {showInvite && <InviteAdminModal onClose={() => setShowInvite(false)} />}

      {editingAdmin && (
        <AdminModal
          targetAdmin={editingAdmin}
          onClose={() => setEditingAdmin(null)}
          onSaved={handleSaved}
          onDelete={handleDeleteFromModal}
        />
      )}

      {deletingAdmin && (
        <ConfirmDeleteModal
          title="Excluir administrador"
          description={`Tem certeza que deseja excluir "${deletingAdmin.name}"? Esta ação não pode ser desfeita.`}
          isDeleting={
            deleteAdmin.isPending && deleteAdmin.variables === deletingAdmin.uid
          }
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeletingAdmin(null)}
        />
      )}
    </AdminPageContainer>
  );
}
