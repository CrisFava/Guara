import { useNavigate } from '@tanstack/react-router';
import type { InfiniteScrollListColumn } from 'frontend-shared/components/infinite-scroll-list.component';
import { InfiniteScrollList } from 'frontend-shared/components/infinite-scroll-list.component';
import { formatCNPJ } from 'frontend-shared/formatters/formatCnpj';
import { formatPhone } from 'frontend-shared/formatters/formatPhone';
import type { Company } from 'frontend-shared/models/company.model';
import { MdOutlineBusiness } from 'react-icons/md';

import { Badge } from '@/components/ui/badge.component';

interface CompaniesTableProps {
  companies: Company[];
  isLoading?: boolean;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  fetchNextPage?: () => void;
  error?: unknown;
  onRetry?: () => void;
}

export function CompaniesTable({
  companies,
  isLoading,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  error,
  onRetry,
}: CompaniesTableProps) {
  const navigate = useNavigate();

  const columns: InfiniteScrollListColumn<Company>[] = [
    {
      key: 'name',
      header: 'Nome',
      render: (company) => (
        <span className="text-[13px] font-semibold text-text">
          {company.displayName}
        </span>
      ),
    },
    {
      key: 'cnpj',
      header: 'CNPJ',
      render: (company) => (
        <span className="text-[13px] text-text-sub">
          {formatCNPJ(company.legalInformation.documentNumber)}
        </span>
      ),
    },
    {
      key: 'contact',
      header: 'Contato',
      render: (company) => (
        <div className="flex flex-col gap-0.5">
          <span className="text-[12px] text-text-sub">
            {company.contact.email || '—'}
          </span>
          {company.contact.phone && (
            <span className="text-[12px] text-text-muted">
              {formatPhone(company.contact.phone)}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'stage',
      header: 'Estágio',
      render: (company) => (
        <div className="flex flex-wrap gap-1.5">
          <Badge
            variant={
              company.companyStage === 'inactive'
                ? 'danger'
                : company.companyStage === 'operacional'
                  ? 'orange'
                  : 'default'
            }
          >
            {company.companyStage === 'inactive'
              ? 'inativo'
              : company.companyStage}
          </Badge>
        </div>
      ),
    },
  ];

  return (
    <InfiniteScrollList
      columns={columns}
      rows={companies}
      getRowId={(company) => company.companyId}
      onRowClick={(company) =>
        navigate({
          to: '/companies/$company_id',
          params: { company_id: company.companyId },
        })
      }
      emptyState={
        <div className="flex flex-col items-center gap-2 py-16">
          <MdOutlineBusiness size={28} className="text-text-muted" />
          <p className="text-[13px] text-text-muted">
            Nenhum cliente encontrado.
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
