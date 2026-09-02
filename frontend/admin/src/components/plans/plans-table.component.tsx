import type { InfiniteScrollListColumn } from 'frontend-shared/components/infinite-scroll-list.component';
import { InfiniteScrollList } from 'frontend-shared/components/infinite-scroll-list.component';
import { formatCurrency } from 'frontend-shared/formatters/formatCurrency';
import { MdOutlineInventory2 } from 'react-icons/md';

import { Badge } from '@/components/ui/badge.component';
import {
  PLAN_BILLING_TYPE_LABELS,
  PLAN_FEATURE_LABELS,
} from '@/models/plan.model';
import type { Plan } from '@/models/plan.model';

interface PlansTableProps {
  plans: Plan[];
  onSelect: (plan: Plan) => void;
  isLoading?: boolean;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  fetchNextPage?: () => void;
  error?: unknown;
  onRetry?: () => void;
}

export function PlansTable({
  plans,
  onSelect,
  isLoading,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  error,
  onRetry,
}: PlansTableProps) {
  const columns: InfiniteScrollListColumn<Plan>[] = [
    {
      key: 'name',
      header: 'Nome',
      render: (plan) => (
        <span className="text-[13px] font-semibold text-text">
          {plan.name}
        </span>
      ),
    },
    {
      key: 'billingType',
      header: 'Cobrança',
      render: (plan) => (
        <span className="text-[13px] text-text-sub">
          {PLAN_BILLING_TYPE_LABELS[plan.billingType]}
        </span>
      ),
    },
    {
      key: 'value',
      header: 'Valor',
      render: (plan) => (
        <span className="text-[13px] text-text-sub">
          {formatCurrency(plan.value)}
        </span>
      ),
    },
    {
      key: 'features',
      header: 'Funcionalidades',
      render: (plan) => (
        <div className="flex flex-wrap gap-1">
          {plan.features.length === 0 && (
            <span className="text-[12px] text-text-muted">—</span>
          )}
          {plan.features.map((feature) => (
            <Badge key={feature} variant="default">
              {PLAN_FEATURE_LABELS[feature]}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'taskLimit',
      header: 'Limite de tarefas',
      render: (plan) => (
        <span className="text-[13px] text-text-sub">{plan.taskLimit}</span>
      ),
    },
  ];

  return (
    <InfiniteScrollList
      columns={columns}
      rows={plans}
      getRowId={(plan) => plan.planId}
      onRowClick={onSelect}
      emptyState={
        <div className="flex flex-col items-center gap-2 py-16">
          <MdOutlineInventory2 size={28} className="text-text-muted" />
          <p className="text-[13px] text-text-muted">
            Nenhum plano cadastrado.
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
