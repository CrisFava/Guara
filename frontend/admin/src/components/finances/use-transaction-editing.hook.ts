import type { Company } from 'frontend-shared/models/company.model';
import {
  formatCompetencia,
  fromDateInput,
  parseCompetencia,
  toDateInput,
} from 'frontend-shared/utils/date.util';
import { useRef, useState } from 'react';
import { toast } from 'react-toastify';

import type {
  DraftTransaction,
  TransactionFieldName,
  TransactionFieldRefs,
} from '@/components/finances/editable-transaction-row.component';
import {
  isDraftTransactionDirty,
  toDraftTransaction,
} from '@/components/finances/editable-transaction-row.component';
import { EMPTY_RECURRENCE } from '@/components/finances/recurrence-select.component';
import type {
  FinanceCategoryType,
  PaymentMethod,
  Transaction,
  TransactionType,
} from '@/models/finance.model';
import {
  useDeleteTransactionMutation,
  useMarkTransactionPaidMutation,
  useSaveTransactionMutation,
  useUnmarkTransactionPaidMutation,
} from '@/queries/finance.queries';

export const NEW_ROW_ID = '__new__';

export function emptyDraft(
  defaultType: TransactionType = 'saida',
): DraftTransaction {
  return {
    transactionId: NEW_ROW_ID,
    dueDate: toDateInput(Date.now()),
    paidDate: '',
    accrualDate: formatCompetencia(Date.now()),
    type: defaultType,
    status: 'previsto',
    category: '',
    subcategoryId: '',
    description: '',
    companyId: '',
    companyLabel: '',
    amount: '',
    paymentMethod: '',
    installmentIndexText: '',
    accountId: '',
    recurrence: EMPTY_RECURRENCE,
  };
}

/** Depois de criar um lançamento, a próxima linha nova herda tipo/competência/forma de
 * pagamento/conta do anterior — normalmente se repetem num lote de lançamentos seguidos. */
function nextDraftAfterCreate(prev: DraftTransaction): DraftTransaction {
  return {
    ...emptyDraft(prev.type),
    accrualDate: prev.accrualDate,
    paymentMethod: prev.paymentMethod,
    accountId: prev.accountId,
  };
}

interface UseTransactionEditingParams {
  transactions: Transaction[];
  companies: Company[];
  presetType?: TransactionType;
}

/**
 * Estado + handlers da edição inline (uma linha por vez), extraído de
 * `FinanceTransactionsTab` pra ser compartilhado entre a visão paginada
 * (Lançamentos/Pró-labore) e a visão de fetch completo (Contas a
 * Pagar/Receber) — ambas editam do mesmo jeito, só a origem da lista de
 * `transactions` muda.
 */
export function useTransactionEditing({
  transactions,
  companies,
  presetType,
}: UseTransactionEditingParams) {
  const saveTransaction = useSaveTransactionMutation();
  const markTransactionPaid = useMarkTransactionPaidMutation();
  const unmarkTransactionPaid = useUnmarkTransactionPaidMutation();
  const deleteTransaction = useDeleteTransactionMutation();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftTransaction | null>(null);
  const [newRowSeq, setNewRowSeq] = useState(0);
  const [newRowBaseline, setNewRowBaseline] = useState<DraftTransaction>(
    emptyDraft(presetType),
  );
  const [focusField, setFocusField] = useState<
    TransactionFieldName | undefined
  >();
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<TransactionFieldName, string>>
  >({});
  const fieldRefs = useRef<TransactionFieldRefs>({});
  const [isSaving, setIsSaving] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [deletingTransaction, setDeletingTransaction] =
    useState<Transaction | null>(null);

  const startAdd = () => {
    const base = emptyDraft(presetType);
    setEditingId(NEW_ROW_ID);
    setNewRowBaseline(base);
    setDraft(base);
    setFocusField(undefined);
    setFieldErrors({});
    setNewRowSeq((s) => s + 1);
  };

  const startEdit = (t: Transaction, field?: TransactionFieldName) => {
    setEditingId(t.transactionId);
    setDraft(toDraftTransaction(t));
    setFocusField(field);
    setFieldErrors({});
  };

  const clearEditing = () => {
    setEditingId(null);
    setDraft(null);
    setShowDiscardConfirm(false);
    setFieldErrors({});
  };

  const requestCancel = () => {
    if (
      editingId === NEW_ROW_ID &&
      draft &&
      isDraftTransactionDirty(draft, newRowBaseline)
    ) {
      setShowDiscardConfirm(true);
      return;
    }
    clearEditing();
  };

  const updateDraft = (patch: Partial<DraftTransaction>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    if (Object.keys(fieldErrors).length > 0) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        if ('category' in patch) {
          delete next.category;
        }
        if ('paymentMethod' in patch) {
          delete next.paymentMethod;
        }
        if ('accountId' in patch) {
          delete next.account;
        }
        if ('amount' in patch) {
          delete next.amount;
        }
        if ('accrualDate' in patch) {
          delete next.accrualDate;
        }
        if ('dueDate' in patch) {
          delete next.dueDate;
        }
        return next;
      });
    }
  };

  const handleSave = async () => {
    if (!draft || !editingId) {
      return;
    }

    const accrualDate = parseCompetencia(draft.accrualDate);
    const errors: Partial<Record<TransactionFieldName, string>> = {};
    if (!accrualDate) {
      errors.accrualDate = 'Competência inválida';
    }
    if (!draft.category) {
      errors.category = 'Obrigatório';
    }
    if (!draft.amount) {
      errors.amount = 'Obrigatório';
    }
    if (!draft.paymentMethod) {
      errors.paymentMethod = 'Obrigatório';
    }
    if (!draft.accountId) {
      errors.account = 'Obrigatório';
    }
    if (!draft.dueDate) {
      errors.dueDate = 'Obrigatório';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      const focusOrder: TransactionFieldName[] = [
        'dueDate',
        'accrualDate',
        'category',
        'amount',
        'paymentMethod',
        'account',
      ];
      const firstInvalid = focusOrder.find((f) => errors[f]);
      if (firstInvalid) {
        fieldRefs.current[firstInvalid]?.focus();
      }
      return;
    }
    if (!accrualDate) {
      return;
    }
    setFieldErrors({});

    const matchedCompany = companies.find(
      (c) =>
        c.displayName.trim().toLowerCase() ===
        draft.companyLabel.trim().toLowerCase(),
    );

    if (
      editingId === NEW_ROW_ID &&
      draft.recurrence.mode === 'parcelado' &&
      !draft.recurrence.installmentsText
    ) {
      toast.error('Informe o número de parcelas.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingId === NEW_ROW_ID) {
        const created = await saveTransaction.mutateAsync({
          type: draft.type,
          category: draft.category as FinanceCategoryType,
          subcategoryId: draft.subcategoryId || undefined,
          companyId: matchedCompany?.companyId,
          companyName: matchedCompany
            ? undefined
            : draft.companyLabel.trim() || undefined,
          amount: Number(draft.amount),
          paymentMethod: draft.paymentMethod as PaymentMethod,
          accountId: draft.accountId,
          dueDate: fromDateInput(draft.dueDate),
          accrualDate,
          description: draft.description.trim() || undefined,
          installments:
            draft.recurrence.mode === 'parcelado'
              ? Number(draft.recurrence.installmentsText)
              : undefined,
          isRecurring:
            draft.recurrence.mode === 'recorrente' ? true : undefined,
          recurrenceEndDate:
            draft.recurrence.mode === 'recorrente' &&
            draft.recurrence.recurrenceEndDate
              ? fromDateInput(draft.recurrence.recurrenceEndDate)
              : undefined,
        });
        if (draft.status === 'realizado') {
          const createdTx = Array.isArray(created) ? created[0] : created;
          await markTransactionPaid.mutateAsync({
            transactionId: createdTx.transactionId,
            paidDate: draft.paidDate
              ? fromDateInput(draft.paidDate)
              : Date.now(),
          });
        }
        toast.success('Lançamento criado!');
        const next = nextDraftAfterCreate(draft);
        setNewRowBaseline(next);
        setDraft(next);
        setNewRowSeq((s) => s + 1);
      } else {
        const source = transactions.find((t) => t.transactionId === editingId)!;
        await saveTransaction.mutateAsync({
          transactionId: editingId,
          type: draft.type,
          category: draft.category as FinanceCategoryType,
          subcategoryId: draft.subcategoryId || undefined,
          companyId: matchedCompany?.companyId,
          companyName: matchedCompany
            ? undefined
            : draft.companyLabel.trim() || undefined,
          amount: Number(draft.amount),
          paymentMethod: draft.paymentMethod as PaymentMethod,
          accountId: draft.accountId,
          dueDate: fromDateInput(draft.dueDate),
          accrualDate,
          description: draft.description.trim() || undefined,
          installmentIndex: draft.installmentIndexText
            ? Number(draft.installmentIndexText)
            : undefined,
        });

        const sourceStatus =
          source.status === 'atrasado' ? 'previsto' : source.status;
        if (
          draft.status === 'realizado' &&
          (sourceStatus !== 'realizado' ||
            draft.paidDate !== toDateInput(source.paidDate))
        ) {
          await markTransactionPaid.mutateAsync({
            transactionId: editingId,
            paidDate: draft.paidDate
              ? fromDateInput(draft.paidDate)
              : Date.now(),
          });
        } else if (
          draft.status === 'previsto' &&
          sourceStatus === 'realizado'
        ) {
          await unmarkTransactionPaid.mutateAsync(editingId);
        }
        toast.success('Lançamento atualizado!');
        clearEditing();
      }
    } catch {
      toast.error('Não foi possível salvar. Tente novamente.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingTransaction) {
      return;
    }
    try {
      await deleteTransaction.mutateAsync(deletingTransaction.transactionId);
      toast.success('Lançamento excluído!');
      setDeletingTransaction(null);
    } catch {
      toast.error('Não foi possível excluir. Tente novamente.');
    }
  };

  return {
    editingId,
    draft,
    newRowSeq,
    focusField,
    fieldErrors,
    fieldRefs,
    isSaving,
    showDiscardConfirm,
    deletingTransaction,
    setShowDiscardConfirm,
    setDeletingTransaction,
    startAdd,
    startEdit,
    clearEditing,
    requestCancel,
    updateDraft,
    handleSave,
    handleDelete,
    isDeleting: deleteTransaction.isPending,
  };
}
