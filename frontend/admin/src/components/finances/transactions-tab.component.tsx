import { useInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import type { InfiniteScrollListColumn } from 'frontend-shared/components/infinite-scroll-list.component';
import { InfiniteScrollList } from 'frontend-shared/components/infinite-scroll-list.component';
import { RefreshButton } from 'frontend-shared/components/refresh-button.component';
import { formatCurrency } from 'frontend-shared/formatters/formatCurrency';
import {
  formatDateShort,
  formatMonthYear,
} from 'frontend-shared/formatters/formatDate';
import { useDebouncedValue } from 'frontend-shared/hooks/use-debounced-value.hook';
import { useMemo, useState } from 'react';
import { MdAdd, MdDeleteOutline, MdEdit } from 'react-icons/md';

import { CreateAccountModal } from '@/components/finances/create-account-modal.component';
import type { TransactionFieldName } from '@/components/finances/editable-transaction-row.component';
import { EditableTransactionRow } from '@/components/finances/editable-transaction-row.component';
import type { PeriodValue } from '@/components/finances/period-filter.component';
import {
  currentMonthPeriod,
  getPeriodRange,
  isWithinPeriod,
  PeriodFilter,
} from '@/components/finances/period-filter.component';
import {
  NEW_ROW_ID,
  useTransactionEditing,
} from '@/components/finances/use-transaction-editing.hook';
import { ConfirmDeleteModal } from '@/components/layout/confirm-delete-modal.component';
import { UnsavedChangesModal } from '@/components/settings/unsaved-changes-modal.component';
import { Badge } from '@/components/ui/badge.component';
import { FormSelect } from '@/components/ui/form-select.component';
import {
  FINANCE_CATEGORY_TYPE_LABELS,
  FINANCE_CATEGORY_TYPES,
  PAYMENT_METHOD_LABELS,
  TRANSACTION_STATUS_LABELS,
  TRANSACTION_TYPE_CATEGORY_TYPES,
  TRANSACTION_TYPES,
  TRANSACTION_TYPE_LABELS,
} from '@/models/finance.model';
import type {
  FinanceCategoryType,
  Transaction,
  TransactionStatus,
  TransactionType,
} from '@/models/finance.model';
import { companiesQueryOptions } from '@/queries/company.queries';
import {
  financeAccountsQueryOptions,
  financeSubcategoriesQueryOptions,
  transactionsInfiniteQueryOptions,
  transactionsQueryOptions,
} from '@/queries/finance.queries';

const STATUS_BADGE_VARIANT: Record<
  TransactionStatus,
  'warning' | 'success' | 'danger'
> = {
  previsto: 'warning',
  realizado: 'success',
  atrasado: 'danger',
};

function installmentLabel(t: Transaction): string {
  return t.installmentIndex && t.installmentTotal
    ? `${t.installmentIndex}/${t.installmentTotal}`
    : '—';
}

interface TextCellProps {
  value: string;
  onClick: () => void;
  maxWidth: string;
  className: string;
}

/** Célula de texto truncada (reticências) com o valor completo no `title` — evita que a linha cresça em altura com conteúdo longo (ex.: descrição). */
function TextCell({ value, onClick, maxWidth, className }: TextCellProps) {
  return (
    <td
      onClick={onClick}
      title={value}
      className={`cursor-pointer truncate px-4 py-3 text-[13px] ${maxWidth} ${className}`}
    >
      {value}
    </td>
  );
}

const COLUMN_HEADERS = [
  '',
  'Vencimento',
  'Data do pagamento',
  'Competência',
  'Tipo',
  'Status',
  'Categoria',
  'Subcategoria',
  'Descrição',
  'Cliente / Projeto',
  'Valor',
  'Forma de pagamento',
  'Parcela N°',
  'Conta',
];

/**
 * Colunas passadas ao `InfiniteScrollList` só pra gerar o cabeçalho certo — o
 * `render` nunca é chamado de verdade, já que `renderRowOverride`/`prependRow`
 * sempre supre a linha inteira (visualização ou edição), pois as colunas têm
 * onClick individual por célula. Compartilhada pelas duas visões (fetch
 * completo e paginada) pra manter cabeçalho/fundo/fonte centralizados no
 * `InfiniteScrollList`, sem duplicar `<table>`/`<thead>` à mão.
 */
const TRANSACTION_COLUMNS: InfiniteScrollListColumn<Transaction>[] =
  COLUMN_HEADERS.map((header, i) => ({
    key: `col-${i}`,
    header,
    render: () => null,
  }));

interface TransactionRowProps {
  t: Transaction;
  isAnyRowEditing: boolean;
  startEdit: (t: Transaction, field?: TransactionFieldName) => void;
  onDeleteClick: (t: Transaction) => void;
}

/** Linha de visualização (não-edição) de um lançamento — clicar numa célula entra em edição naquele campo. */
function TransactionRow({
  t,
  isAnyRowEditing,
  startEdit,
  onDeleteClick,
}: TransactionRowProps) {
  return (
    <tr className="group border-b border-border last:border-0 transition-colors hover:bg-bg/60">
      <td className="whitespace-nowrap px-2 py-3">
        {!isAnyRowEditing && (
          <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
            <button
              type="button"
              title="Editar"
              onClick={() => startEdit(t)}
              className="flex h-6 w-6 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-orange/10 hover:text-orange"
            >
              <MdEdit size={14} />
            </button>
            <button
              type="button"
              title="Excluir"
              onClick={() => onDeleteClick(t)}
              className="flex h-6 w-6 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
            >
              <MdDeleteOutline size={14} />
            </button>
          </div>
        )}
      </td>
      <TextCell
        onClick={() => startEdit(t, 'dueDate')}
        value={formatDateShort(t.dueDate)}
        maxWidth="max-w-28"
        className="text-text-sub"
      />
      <TextCell
        onClick={() => startEdit(t, 'paidDate')}
        value={t.paidDate ? formatDateShort(t.paidDate) : '—'}
        maxWidth="max-w-28"
        className="text-text-sub"
      />
      <TextCell
        onClick={() => startEdit(t, 'accrualDate')}
        value={formatMonthYear(t.accrualDate)}
        maxWidth="max-w-24"
        className="text-text-sub"
      />
      <TextCell
        onClick={() => startEdit(t, 'type')}
        value={TRANSACTION_TYPE_LABELS[t.type]}
        maxWidth="max-w-20"
        className={[
          'font-semibold',
          t.type === 'entrada' ? 'text-success' : 'text-danger',
        ].join(' ')}
      />
      <td onClick={() => startEdit(t, 'status')} className="cursor-pointer px-4 py-3 text-[13px]">
        <div className="flex items-center gap-1.5">
          <Badge variant={STATUS_BADGE_VARIANT[t.status]}>
            {TRANSACTION_STATUS_LABELS[t.status]}
          </Badge>
          {t.origin === 'contas' && (
            <span title="Criado via Contas a Pagar/Receber">
              <Badge variant="default">Contas</Badge>
            </span>
          )}
          {t.origin === 'auto' && (
            <span title="Gerado automaticamente (contrato, cadastro recorrente ou pró-labore)">
              <Badge variant="teal">Auto</Badge>
            </span>
          )}
          {t.origin === 'asaas' && (
            <span title="Sincronizado da integração Asaas">
              <Badge variant="purple">Asaas</Badge>
            </span>
          )}
        </div>
      </td>
      <TextCell
        onClick={() => startEdit(t, 'category')}
        value={FINANCE_CATEGORY_TYPE_LABELS[t.category]}
        maxWidth="max-w-36"
        className="text-text"
      />
      <TextCell
        onClick={() => startEdit(t, 'subcategory')}
        value={t.subcategoryName ?? '—'}
        maxWidth="max-w-36"
        className="text-text-sub"
      />
      <TextCell
        onClick={() => startEdit(t, 'description')}
        value={t.description ?? '—'}
        maxWidth="max-w-56"
        className="text-text-sub"
      />
      <TextCell
        onClick={() => startEdit(t, 'company')}
        value={t.companyName ?? '—'}
        maxWidth="max-w-40"
        className="text-text-sub"
      />
      <TextCell
        onClick={() => startEdit(t, 'amount')}
        value={`${t.type === 'entrada' ? '+ ' : '- '}${formatCurrency(t.amount)}`}
        maxWidth="max-w-32"
        className={[
          'font-semibold',
          t.type === 'entrada' ? 'text-success' : 'text-danger',
        ].join(' ')}
      />
      <TextCell
        onClick={() => startEdit(t, 'paymentMethod')}
        value={PAYMENT_METHOD_LABELS[t.paymentMethod]}
        maxWidth="max-w-36"
        className="text-text-sub"
      />
      <TextCell
        onClick={() => startEdit(t, 'installmentIndex')}
        value={installmentLabel(t)}
        maxWidth="max-w-16"
        className="text-text-sub"
      />
      <TextCell
        onClick={() => startEdit(t, 'account')}
        value={t.accountName}
        maxWidth="max-w-36"
        className="text-text-sub"
      />
    </tr>
  );
}

interface Props {
  /** Título mostrado acima da tabela — só usado nas visões de Contas a Pagar/Receber. */
  title?: string;
  /** Trava o tipo (some com o filtro de Tipo e o filtro de categoria só mostra as desse tipo). */
  presetType?: TransactionType;
  /** Trava a categoria (some com o filtro de Categoria). Usado pela aba Pró-labore. */
  presetCategory?: FinanceCategoryType;
  /**
   * Visão "Contas a Pagar/Receber": mostra só previsto/atrasado (nunca realizado),
   * some com a opção "Realizado" no filtro de Status, ordena por vencimento e
   * mostra os cards de resumo (Em aberto / Vencido / A vencer).
   */
  pendingOnly?: boolean;
}

/**
 * Dispatcher: `pendingOnly` decide entre a visão de fetch completo (Contas a
 * Pagar/Receber — "atrasado sempre aparece independente do período" é uma
 * união de predicados que não paginamos) e a visão paginada por cursor
 * (Lançamentos/Pró-labore). Um componente por visão porque cada uma chama um
 * hook de dados diferente (`useSuspenseQuery` vs `useInfiniteQuery`) — não dá
 * pra alternar hooks dentro do mesmo componente.
 */
export function FinanceTransactionsTab(props: Props = {}) {
  return props.pendingOnly ? (
    <PendingTransactionsTab {...props} />
  ) : (
    <PaginatedTransactionsTab {...props} />
  );
}

function PendingTransactionsTab({
  title,
  presetType,
  presetCategory,
}: Props) {
  const {
    data: transactions,
    isFetching: isFetchingTransactions,
    refetch: refetchTransactions,
  } = useSuspenseQuery(transactionsQueryOptions());
  const { data: companies } = useSuspenseQuery(companiesQueryOptions());
  const { data: subcategories } = useSuspenseQuery(
    financeSubcategoriesQueryOptions(),
  );
  const { data: accounts } = useSuspenseQuery(financeAccountsQueryOptions());

  const [filterType, setFilterType] = useState<'' | TransactionType>(
    presetType ?? '',
  );
  const [filterStatus, setFilterStatus] = useState<'' | TransactionStatus>('');
  const [filterCategory, setFilterCategory] = useState<
    '' | FinanceCategoryType
  >('');
  const [period, setPeriod] = useState<PeriodValue>(currentMonthPeriod());
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);

  const categoryOptions = presetType
    ? TRANSACTION_TYPE_CATEGORY_TYPES[presetType]
    : FINANCE_CATEGORY_TYPES;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    // Atrasado sempre aparece, período só recorta previsto/realizado — um
    // item vencido não deve sumir só porque a janela mudou de mês.
    const inPeriod = (t: Transaction) =>
      t.status === 'atrasado' || isWithinPeriod(t.dueDate, period);
    const result = transactions
      .filter((t) => !presetType || t.type === presetType)
      .filter((t) => !presetCategory || t.category === presetCategory)
      .filter((t) => t.status !== 'realizado')
      .filter((t) => !filterType || t.type === filterType)
      .filter((t) => !filterStatus || t.status === filterStatus)
      .filter((t) => !filterCategory || t.category === filterCategory)
      .filter(inPeriod)
      .filter(
        (t) =>
          !term ||
          t.companyName?.toLowerCase().includes(term) ||
          FINANCE_CATEGORY_TYPE_LABELS[t.category]
            .toLowerCase()
            .includes(term) ||
          t.subcategoryName?.toLowerCase().includes(term) ||
          t.description?.toLowerCase().includes(term),
      );
    return [...result].sort((a, b) => a.dueDate - b.dueDate);
  }, [
    transactions,
    presetType,
    presetCategory,
    filterType,
    filterStatus,
    filterCategory,
    period,
    search,
  ]);

  const summary = useMemo(() => {
    const overdue = filtered.filter((t) => t.status === 'atrasado');
    const upcoming = filtered.filter((t) => t.status === 'previsto');
    const sum = (list: Transaction[]) =>
      list.reduce((acc, t) => acc + t.amount, 0);
    return {
      open: { count: filtered.length, total: sum(filtered) },
      overdue: { count: overdue.length, total: sum(overdue) },
      upcoming: { count: upcoming.length, total: sum(upcoming) },
    };
  }, [filtered]);

  const editing = useTransactionEditing({ transactions, companies, presetType });
  const {
    editingId,
    draft,
    newRowSeq,
    focusField,
    fieldErrors,
    fieldRefs,
    isSaving,
    showDiscardConfirm,
    setShowDiscardConfirm,
    deletingTransaction,
    setDeletingTransaction,
    startEdit,
    clearEditing,
    requestCancel,
    updateDraft,
    handleSave,
    handleDelete,
    isDeleting,
  } = editing;

  return (
    <div className="space-y-4">
      {title && <h2 className="text-[15px] font-bold text-text">{title}</h2>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
            Em aberto
          </p>
          <p className="mt-1 text-xl font-semibold text-text">
            {formatCurrency(summary.open.total)}
          </p>
          <p className="text-[11px] text-text-muted">
            {summary.open.count}{' '}
            {summary.open.count === 1 ? 'lançamento' : 'lançamentos'}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
            Vencido
          </p>
          <p className="mt-1 text-xl font-semibold text-danger">
            {formatCurrency(summary.overdue.total)}
          </p>
          <p className="text-[11px] text-text-muted">
            {summary.overdue.count}{' '}
            {summary.overdue.count === 1 ? 'lançamento' : 'lançamentos'}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
            A vencer
          </p>
          <p className="mt-1 text-xl font-semibold text-text">
            {formatCurrency(summary.upcoming.total)}
          </p>
          <p className="text-[11px] text-text-muted">
            {summary.upcoming.count}{' '}
            {summary.upcoming.count === 1 ? 'lançamento' : 'lançamentos'}
          </p>
        </div>
      </div>

      {!editingId && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            {!presetType && (
              <div className="flex flex-col gap-1">
                <span className="form-label">Tipo</span>
                <FormSelect
                  value={filterType}
                  onChange={(value) => setFilterType(value as '' | TransactionType)}
                >
                  <option value="">Todos</option>
                  {TRANSACTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {TRANSACTION_TYPE_LABELS[t]}
                    </option>
                  ))}
                </FormSelect>
              </div>
            )}

            <div className="flex flex-col gap-1">
              <span className="form-label">Status</span>
              <FormSelect
                value={filterStatus}
                onChange={(value) => setFilterStatus(value as '' | TransactionStatus)}
              >
                <option value="">Todos</option>
                <option value="previsto">Previsto</option>
                <option value="atrasado">Atrasado</option>
              </FormSelect>
            </div>

            {!presetCategory && (
              <div className="flex flex-col gap-1">
                <span className="form-label">Categoria</span>
                <FormSelect
                  value={filterCategory}
                  onChange={(value) =>
                    setFilterCategory(value as '' | FinanceCategoryType)
                  }
                >
                  <option value="">Todas</option>
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>
                      {FINANCE_CATEGORY_TYPE_LABELS[c]}
                    </option>
                  ))}
                </FormSelect>
              </div>
            )}

            <PeriodFilter value={period} onChange={setPeriod} />

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente"
              className="rounded-md border border-border bg-card px-3 py-2 text-sm text-text outline-none transition-colors focus:border-orange"
            />
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <RefreshButton
              onRefresh={() => refetchTransactions()}
              isRefreshing={isFetchingTransactions}
            />
            <button
              onClick={() => setShowCreateModal(true)}
              className="btn-primary px-4"
            >
              <MdAdd size={16} />
              {presetType === 'entrada'
                ? 'Criar Conta a Receber'
                : 'Criar Conta a Pagar'}
            </button>
          </div>
        </div>
      )}

      <InfiniteScrollList
        columns={TRANSACTION_COLUMNS}
        rows={filtered}
        getRowId={(t) => t.transactionId}
        renderRowOverride={(t) =>
          t.transactionId === editingId && draft ? (
            <EditableTransactionRow
              key={t.transactionId}
              draft={draft}
              installmentTotal={t.installmentTotal}
              companies={companies}
              subcategories={subcategories}
              accounts={accounts}
              isSaving={isSaving}
              fieldRefs={fieldRefs}
              focusField={focusField}
              errors={fieldErrors}
              onChange={updateDraft}
              onSave={() => void handleSave()}
              onCancel={requestCancel}
            />
          ) : (
            <TransactionRow
              t={t}
              isAnyRowEditing={!!editingId}
              startEdit={startEdit}
              onDeleteClick={setDeletingTransaction}
            />
          )
        }
        prependRow={
          editingId === NEW_ROW_ID && draft ? (
            <EditableTransactionRow
              key={`new-${newRowSeq}`}
              draft={draft}
              isNewRow
              companies={companies}
              subcategories={subcategories}
              accounts={accounts}
              isSaving={isSaving}
              fieldRefs={fieldRefs}
              focusField={focusField}
              errors={fieldErrors}
              onChange={updateDraft}
              onSave={() => void handleSave()}
              onCancel={requestCancel}
            />
          ) : undefined
        }
        emptyState={
          <div className="px-4 py-10 text-center text-text-muted">
            Nenhum lançamento encontrado.
          </div>
        }
      />

      {showDiscardConfirm && (
        <UnsavedChangesModal
          description="Você tem um lançamento não salvo. Se sair agora, ele será perdido."
          onDiscard={clearEditing}
          onCancel={() => setShowDiscardConfirm(false)}
        />
      )}

      {deletingTransaction && (
        <ConfirmDeleteModal
          title="Excluir lançamento"
          description={`Excluir "${FINANCE_CATEGORY_TYPE_LABELS[deletingTransaction.category]}"? Esta ação não pode ser desfeita.`}
          isDeleting={isDeleting}
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeletingTransaction(null)}
        />
      )}

      {showCreateModal && presetType && (
        <CreateAccountModal
          type={presetType}
          companies={companies}
          subcategories={subcategories}
          accounts={accounts}
          onClose={() => setShowCreateModal(false)}
          onCreated={() => setShowCreateModal(false)}
        />
      )}
    </div>
  );
}

function PaginatedTransactionsTab({ presetType, presetCategory }: Props) {
  const { data: companies } = useSuspenseQuery(companiesQueryOptions());
  const { data: subcategories } = useSuspenseQuery(
    financeSubcategoriesQueryOptions(),
  );
  const { data: accounts } = useSuspenseQuery(financeAccountsQueryOptions());

  const [filterType, setFilterType] = useState<'' | TransactionType>(
    presetType ?? '',
  );
  const [filterStatus, setFilterStatus] = useState<'' | TransactionStatus>('');
  const [filterCategory, setFilterCategory] = useState<
    '' | FinanceCategoryType
  >('');
  const [period, setPeriod] = useState<PeriodValue>(currentMonthPeriod());
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);

  const categoryOptions = presetType
    ? TRANSACTION_TYPE_CATEGORY_TYPES[presetType]
    : FINANCE_CATEGORY_TYPES;

  const { start, end } = getPeriodRange(period);
  const filters = {
    type: (presetType ?? filterType) || undefined,
    category: (presetCategory ?? filterCategory) || undefined,
    status: filterStatus || undefined,
    periodStart: start,
    periodEnd: end,
    search: debouncedSearch.trim() || undefined,
  };

  const {
    data,
    isPending,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    error,
    refetch,
  } = useInfiniteQuery(transactionsInfiniteQueryOptions(filters));

  const transactions = useMemo(
    () => data?.pages.flatMap((page) => page.items) ?? [],
    [data],
  );

  const editing = useTransactionEditing({ transactions, companies, presetType });
  const {
    editingId,
    draft,
    newRowSeq,
    focusField,
    fieldErrors,
    fieldRefs,
    isSaving,
    showDiscardConfirm,
    setShowDiscardConfirm,
    deletingTransaction,
    setDeletingTransaction,
    startAdd,
    startEdit,
    clearEditing,
    requestCancel,
    updateDraft,
    handleSave,
    handleDelete,
    isDeleting,
  } = editing;

  return (
    <div className="space-y-4">
      {!editingId && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            {!presetType && (
              <div className="flex flex-col gap-1">
                <span className="form-label">Tipo</span>
                <FormSelect
                  value={filterType}
                  onChange={(value) => setFilterType(value as '' | TransactionType)}
                >
                  <option value="">Todos</option>
                  {TRANSACTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {TRANSACTION_TYPE_LABELS[t]}
                    </option>
                  ))}
                </FormSelect>
              </div>
            )}

            <div className="flex flex-col gap-1">
              <span className="form-label">Status</span>
              <FormSelect
                value={filterStatus}
                onChange={(value) => setFilterStatus(value as '' | TransactionStatus)}
              >
                <option value="">Todos</option>
                <option value="previsto">Previsto</option>
                <option value="realizado">Realizado</option>
                <option value="atrasado">Atrasado</option>
              </FormSelect>
            </div>

            {!presetCategory && (
              <div className="flex flex-col gap-1">
                <span className="form-label">Categoria</span>
                <FormSelect
                  value={filterCategory}
                  onChange={(value) =>
                    setFilterCategory(value as '' | FinanceCategoryType)
                  }
                >
                  <option value="">Todas</option>
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>
                      {FINANCE_CATEGORY_TYPE_LABELS[c]}
                    </option>
                  ))}
                </FormSelect>
              </div>
            )}

            <PeriodFilter value={period} onChange={setPeriod} />

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente"
              className="rounded-md border border-border bg-card px-3 py-2 text-sm text-text outline-none transition-colors focus:border-orange"
            />
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <RefreshButton
              onRefresh={() => refetch()}
              isRefreshing={isFetching && !isFetchingNextPage}
            />
            <button onClick={startAdd} className="btn-primary px-4">
              <MdAdd size={16} />
              Novo lançamento
            </button>
          </div>
        </div>
      )}

      <InfiniteScrollList
        columns={TRANSACTION_COLUMNS}
        rows={transactions}
        getRowId={(t) => t.transactionId}
        renderRowOverride={(t) =>
          t.transactionId === editingId && draft ? (
            <EditableTransactionRow
              key={t.transactionId}
              draft={draft}
              installmentTotal={t.installmentTotal}
              companies={companies}
              subcategories={subcategories}
              accounts={accounts}
              isSaving={isSaving}
              fieldRefs={fieldRefs}
              focusField={focusField}
              errors={fieldErrors}
              onChange={updateDraft}
              onSave={() => void handleSave()}
              onCancel={requestCancel}
            />
          ) : (
            <TransactionRow
              t={t}
              isAnyRowEditing={!!editingId}
              startEdit={startEdit}
              onDeleteClick={setDeletingTransaction}
            />
          )
        }
        prependRow={
          editingId === NEW_ROW_ID && draft ? (
            <EditableTransactionRow
              key={`new-${newRowSeq}`}
              draft={draft}
              isNewRow
              companies={companies}
              subcategories={subcategories}
              accounts={accounts}
              isSaving={isSaving}
              fieldRefs={fieldRefs}
              focusField={focusField}
              errors={fieldErrors}
              onChange={updateDraft}
              onSave={() => void handleSave()}
              onCancel={requestCancel}
            />
          ) : undefined
        }
        emptyState={
          <div className="px-4 py-10 text-center text-text-muted">
            Nenhum lançamento encontrado.
          </div>
        }
        isLoading={isPending}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        error={error}
        onRetry={() => refetch()}
      />

      {showDiscardConfirm && (
        <UnsavedChangesModal
          description="Você tem um lançamento não salvo. Se sair agora, ele será perdido."
          onDiscard={clearEditing}
          onCancel={() => setShowDiscardConfirm(false)}
        />
      )}

      {deletingTransaction && (
        <ConfirmDeleteModal
          title="Excluir lançamento"
          description={`Excluir "${FINANCE_CATEGORY_TYPE_LABELS[deletingTransaction.category]}"? Esta ação não pode ser desfeita.`}
          isDeleting={isDeleting}
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeletingTransaction(null)}
        />
      )}
    </div>
  );
}
