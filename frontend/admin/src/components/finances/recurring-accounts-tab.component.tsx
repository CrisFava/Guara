import { useSuspenseQuery } from '@tanstack/react-query';
import { RefreshButton } from 'frontend-shared/components/refresh-button.component';
import { formatCurrency } from 'frontend-shared/formatters/formatCurrency';
import { formatMonthYear } from 'frontend-shared/formatters/formatDate';
import { useState } from 'react';
import { MdAdd } from 'react-icons/md';

import { CreateRecurringAccountModal } from '@/components/finances/create-recurring-account-modal.component';
import { Badge } from '@/components/ui/badge.component';
import {
  FINANCE_CATEGORY_TYPE_LABELS,
  TRANSACTION_TYPE_LABELS,
} from '@/models/finance.model';
import type { FinanceRecurringAccount } from '@/models/finance.model';
import { companiesQueryOptions } from '@/queries/company.queries';
import {
  financeAccountsQueryOptions,
  financeSubcategoriesQueryOptions,
  recurringAccountsQueryOptions,
} from '@/queries/finance.queries';

export function FinanceRecurringAccountsTab() {
  const {
    data: recurringAccounts,
    isFetching,
    refetch,
  } = useSuspenseQuery(recurringAccountsQueryOptions());
  const { data: companies } = useSuspenseQuery(companiesQueryOptions());
  const { data: subcategories } = useSuspenseQuery(
    financeSubcategoriesQueryOptions(),
  );
  const { data: accounts } = useSuspenseQuery(financeAccountsQueryOptions());

  const [editing, setEditing] = useState<FinanceRecurringAccount | undefined>();
  const [showModal, setShowModal] = useState(false);

  const openNew = () => {
    setEditing(undefined);
    setShowModal(true);
  };

  const openEdit = (recurringAccount: FinanceRecurringAccount) => {
    setEditing(recurringAccount);
    setShowModal(true);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[15px] font-bold text-text">
            Cadastros recorrentes
          </h2>
          <p className="text-[12px] text-text-muted">
            Contas a Receber ou a Pagar de valor fixo que se replicam
            mensalmente — independente de contrato de cliente.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <RefreshButton onRefresh={() => refetch()} isRefreshing={isFetching} />
          <button type="button" onClick={openNew} className="btn-primary px-4">
            <MdAdd size={16} />
            Novo cadastro
          </button>
        </div>
      </div>

      {recurringAccounts.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-text-muted">
          Nenhum cadastro recorrente ainda.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {recurringAccounts.map((ra) => (
            <button
              key={ra.recurringAccountId}
              type="button"
              onClick={() => openEdit(ra)}
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left transition-colors hover:border-orange"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Badge variant={ra.type === 'entrada' ? 'success' : 'danger'}>
                  {TRANSACTION_TYPE_LABELS[ra.type]}
                </Badge>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-text">
                    {ra.companyName ??
                      ra.description ??
                      FINANCE_CATEGORY_TYPE_LABELS[ra.category]}
                  </p>
                  <p className="truncate text-[11px] text-text-muted">
                    {FINANCE_CATEGORY_TYPE_LABELS[ra.category]}
                    {ra.subcategoryName ? ` · ${ra.subcategoryName}` : ''} ·
                    Dia {ra.day} · {formatMonthYear(ra.startMonth)} —{' '}
                    {ra.isRecurring
                      ? 'recorrente'
                      : ra.endMonth
                        ? formatMonthYear(ra.endMonth)
                        : '—'}
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-[13px] font-bold text-text">
                {formatCurrency(ra.amount)}
              </span>
            </button>
          ))}
        </div>
      )}

      {showModal && (
        <CreateRecurringAccountModal
          recurringAccount={editing}
          companies={companies}
          subcategories={subcategories}
          accounts={accounts}
          onClose={() => setShowModal(false)}
          onSaved={() => setShowModal(false)}
          onDeleted={() => setShowModal(false)}
        />
      )}
    </div>
  );
}
