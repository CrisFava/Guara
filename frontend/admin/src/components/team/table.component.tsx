import type { InfiniteScrollListColumn } from 'frontend-shared/components/infinite-scroll-list.component';
import { InfiniteScrollList } from 'frontend-shared/components/infinite-scroll-list.component';
import { formatAccessLevel } from 'frontend-shared/formatters/formatAccessLevel';
import { formatPhone } from 'frontend-shared/formatters/formatPhone';
import type { AdminProfile } from 'frontend-shared/models/admin.model';
import { MdOutlinePeople } from 'react-icons/md';

import { Badge } from '@/components/ui/badge.component';

interface AdminsTableProps {
  admins: AdminProfile[];
  onEdit: (admin: AdminProfile) => void;
  isLoading?: boolean;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  fetchNextPage?: () => void;
  error?: unknown;
  onRetry?: () => void;
}

export function AdminsTable({
  admins,
  onEdit,
  isLoading,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  error,
  onRetry,
}: AdminsTableProps) {
  const columns: InfiniteScrollListColumn<AdminProfile>[] = [
    {
      key: 'name',
      header: 'Nome',
      render: (admin) => (
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] font-semibold text-text">
            {admin.name}
          </span>
          <span className="text-[12px] text-text-muted">{admin.email}</span>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Contato',
      render: (admin) => (
        <span className="text-[13px] text-text-sub">
          {admin.phone ? formatPhone(admin.phone) : '—'}
        </span>
      ),
    },
    {
      key: 'accessLevel',
      header: 'Nível de acesso',
      render: (admin) => (
        <Badge variant={admin.accessLevel === 'owner' ? 'purple' : 'orange'}>
          {formatAccessLevel(admin.accessLevel)}
        </Badge>
      ),
    },
  ];

  return (
    <InfiniteScrollList
      columns={columns}
      rows={admins}
      getRowId={(admin) => admin.uid}
      onRowClick={onEdit}
      emptyState={
        <div className="flex flex-col items-center gap-2 py-16">
          <MdOutlinePeople size={28} className="text-text-muted" />
          <p className="text-[13px] text-text-muted">
            Nenhum administrador encontrado.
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
