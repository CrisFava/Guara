import { useNavigate } from '@tanstack/react-router';
import type { InfiniteScrollListColumn } from 'frontend-shared/components/infinite-scroll-list.component';
import { InfiniteScrollList } from 'frontend-shared/components/infinite-scroll-list.component';
import type { Guide } from 'frontend-shared/models/guide.model';
import {
  MdOutlineMenuBook,
  MdOutlineLink,
  MdOutlineShare,
} from 'react-icons/md';

import { Badge } from '@/components/ui/badge.component';
import {
  copyPublicGuideLink,
  sharePublicGuideLink,
} from '@/utils/shareLink.util';

interface GuidesTableProps {
  guides: Guide[];
  isLoading?: boolean;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  fetchNextPage?: () => void;
  error?: unknown;
  onRetry?: () => void;
}

export function GuidesTable({
  guides,
  isLoading,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  error,
  onRetry,
}: GuidesTableProps) {
  const navigate = useNavigate();

  const columns: InfiniteScrollListColumn<Guide>[] = [
    {
      key: 'name',
      header: 'Nome',
      render: (guide) => (
        <span className="text-[13px] font-semibold text-text">
          {guide.name}
        </span>
      ),
    },
    {
      key: 'tags',
      header: 'Tags',
      render: (guide) => {
        const tags = [...guide.intentTags, ...guide.platformTags];
        return (
          <div className="flex flex-wrap gap-1">
            {tags.length === 0 && (
              <span className="text-[12px] text-text-muted">—</span>
            )}
            {tags.slice(0, 3).map((tag) => (
              <Badge key={tag} variant="default">
                {tag}
              </Badge>
            ))}
            {tags.length > 3 && (
              <Badge variant="default">+{tags.length - 3}</Badge>
            )}
          </div>
        );
      },
    },
    {
      key: 'companies',
      header: 'Clientes',
      render: (guide) => (
        <span className="text-[13px] text-text-sub">
          {guide.assignedCompanyIds.length}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Ações',
      render: (guide) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            title="Copiar link público"
            onClick={(e) => {
              e.stopPropagation();
              void copyPublicGuideLink(guide.guideId);
            }}
            className="rounded-md p-1.5 text-text-muted transition-colors hover:bg-bg hover:text-text"
          >
            <MdOutlineLink size={16} />
          </button>
          <button
            type="button"
            title="Compartilhar"
            onClick={(e) => {
              e.stopPropagation();
              void sharePublicGuideLink(guide.guideId, guide.name);
            }}
            className="rounded-md p-1.5 text-text-muted transition-colors hover:bg-bg hover:text-text"
          >
            <MdOutlineShare size={16} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <InfiniteScrollList
      columns={columns}
      rows={guides}
      getRowId={(guide) => guide.guideId}
      onRowClick={(guide) =>
        navigate({
          to: '/library/$guideId',
          params: { guideId: guide.guideId },
        })
      }
      emptyState={
        <div className="flex flex-col items-center gap-2 py-16">
          <MdOutlineMenuBook size={28} className="text-text-muted" />
          <p className="text-[13px] text-text-muted">
            Nenhum guia de conteúdo cadastrado.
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
