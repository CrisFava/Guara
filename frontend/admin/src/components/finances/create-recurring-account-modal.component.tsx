import type { CompanyResume } from 'frontend-shared/models/company.model';
import { fromMonthInput, toMonthInput } from 'frontend-shared/utils/date.util';
import { useId } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { MdClose } from 'react-icons/md';
import { toast } from 'react-toastify';

import { FormSelect } from '@/components/ui/form-select.component';
import { MoneyInput } from '@/components/ui/money-input.component';
import { Spinner } from '@/components/ui/spinner.component';
import {
  FINANCE_CATEGORY_TYPE_LABELS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  TRANSACTION_TYPE_CATEGORY_TYPES,
  TRANSACTION_TYPE_LABELS,
  TRANSACTION_TYPES,
} from '@/models/finance.model';
import type {
  FinanceAccount,
  FinanceCategoryType,
  FinanceRecurringAccount,
  FinanceSubcategory,
  PaymentMethod,
  TransactionType,
} from '@/models/finance.model';
import {
  useDeleteRecurringAccountMutation,
  useSaveRecurringAccountMutation,
} from '@/queries/finance.queries';

interface FormValues {
  type: TransactionType;
  companyLabel: string;
  companyId: string;
  category: '' | FinanceCategoryType;
  subcategoryId: string;
  amount: number | '';
  paymentMethod: '' | PaymentMethod;
  accountId: string;
  day: number | '';
  startMonth: string;
  endMonth: string;
  isRecurring: boolean;
  description: string;
}

function defaultValues(
  recurringAccount: FinanceRecurringAccount | undefined,
): FormValues {
  if (!recurringAccount) {
    return {
      type: 'entrada',
      companyLabel: '',
      companyId: '',
      category: '',
      subcategoryId: '',
      amount: '',
      paymentMethod: '',
      accountId: '',
      day: '',
      startMonth: toMonthInput(Date.now()),
      endMonth: '',
      isRecurring: false,
      description: '',
    };
  }
  return {
    type: recurringAccount.type,
    companyLabel: recurringAccount.companyName ?? '',
    companyId: recurringAccount.companyId ?? '',
    category: recurringAccount.category,
    subcategoryId: recurringAccount.subcategoryId ?? '',
    amount: recurringAccount.amount,
    paymentMethod: recurringAccount.paymentMethod,
    accountId: recurringAccount.accountId,
    day: recurringAccount.day,
    startMonth: toMonthInput(recurringAccount.startMonth),
    endMonth: recurringAccount.endMonth
      ? toMonthInput(recurringAccount.endMonth)
      : '',
    isRecurring: recurringAccount.isRecurring,
    description: recurringAccount.description ?? '',
  };
}

interface Props {
  recurringAccount?: FinanceRecurringAccount;
  companies: CompanyResume[];
  subcategories: FinanceSubcategory[];
  accounts: FinanceAccount[];
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}

export function CreateRecurringAccountModal({
  recurringAccount,
  companies,
  subcategories,
  accounts,
  onClose,
  onSaved,
  onDeleted,
}: Props) {
  const companyListId = useId();
  const saveRecurringAccount = useSaveRecurringAccountMutation();
  const deleteRecurringAccount = useDeleteRecurringAccountMutation();

  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({ defaultValues: defaultValues(recurringAccount) });

  const type = useWatch({ control, name: 'type' });
  const category = useWatch({ control, name: 'category' });
  const isRecurring = useWatch({ control, name: 'isRecurring' });
  const availableCategories = TRANSACTION_TYPE_CATEGORY_TYPES[type];
  const availableSubcategories = subcategories.filter(
    (s) => s.categoryType === category,
  );

  const handleCompanyBlur = () => {
    const label = getValues('companyLabel').trim().toLowerCase();
    const matched = companies.find(
      (c) => c.displayName.trim().toLowerCase() === label,
    );
    setValue('companyId', matched?.companyId ?? '');
  };

  const onSubmit = (values: FormValues) => {
    if (!values.isRecurring && !values.endMonth) {
      toast.error('Informe o mês final ou marque como recorrente.');
      return;
    }

    saveRecurringAccount.mutate(
      {
        recurringAccountId: recurringAccount?.recurringAccountId,
        type: values.type,
        category: values.category as FinanceCategoryType,
        subcategoryId: values.subcategoryId || undefined,
        companyId: values.companyId || undefined,
        companyName: values.companyId
          ? undefined
          : values.companyLabel.trim() || undefined,
        amount: Number(values.amount),
        paymentMethod: values.paymentMethod as PaymentMethod,
        accountId: values.accountId,
        day: Number(values.day),
        startMonth: fromMonthInput(values.startMonth),
        endMonth:
          values.isRecurring || !values.endMonth
            ? undefined
            : fromMonthInput(values.endMonth),
        isRecurring: values.isRecurring,
        description: values.description.trim() || undefined,
      },
      {
        onSuccess: () => {
          toast.success('Cadastro salvo!');
          onSaved();
        },
      },
    );
  };

  const handleDelete = () => {
    if (!recurringAccount) {
      return;
    }
    deleteRecurringAccount.mutate(recurringAccount.recurringAccountId, {
      onSuccess: () => {
        toast.success('Cadastro removido!');
        onDeleted();
      },
    });
  };

  return (
    <div
      className="modal-overlay bg-black/50"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 className="text-[15px] font-bold text-text">
            {recurringAccount ? 'Editar cadastro' : 'Novo cadastro recorrente'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-text-muted transition-colors hover:text-text"
          >
            <MdClose size={20} />
          </button>
        </div>

        <form
          id="create-recurring-account-form"
          onSubmit={handleSubmit(onSubmit)}
          className="flex-1 space-y-4 overflow-y-auto p-6"
        >
          <Controller
            name="type"
            control={control}
            render={({ field }) => (
              <FormSelect
                label="Tipo *"
                {...field}
                onChange={(value) => {
                  field.onChange(value);
                  setValue('category', '');
                  setValue('subcategoryId', '');
                }}
              >
                {TRANSACTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TRANSACTION_TYPE_LABELS[t]}
                  </option>
                ))}
              </FormSelect>
            )}
          />

          <div className="flex flex-col gap-1.5">
            <span className="form-label">Cliente / Projeto</span>
            <input
              type="text"
              list={companyListId}
              placeholder="Cliente ou projeto"
              className="rounded-md border border-border bg-card px-3 py-2 text-sm text-text outline-none transition-colors focus:border-primary"
              {...register('companyLabel', { onBlur: handleCompanyBlur })}
            />
            <datalist id={companyListId}>
              {companies.map((c) => (
                <option key={c.companyId} value={c.displayName} />
              ))}
            </datalist>
          </div>

          <div className="form-grid">
            <Controller
              name="category"
              control={control}
              rules={{ required: 'Categoria obrigatória' }}
              render={({ field }) => (
                <FormSelect
                  label="Categoria *"
                  error={errors.category?.message}
                  {...field}
                  onChange={(value) => {
                    field.onChange(value);
                    setValue('subcategoryId', '');
                  }}
                >
                  {availableCategories.map((c) => (
                    <option key={c} value={c}>
                      {FINANCE_CATEGORY_TYPE_LABELS[c]}
                    </option>
                  ))}
                </FormSelect>
              )}
            />

            <Controller
              name="subcategoryId"
              control={control}
              render={({ field }) => (
                <FormSelect
                  label="Subcategoria"
                  disabled={!category}
                  {...field}
                >
                  <option value="">— nenhuma —</option>
                  {availableSubcategories.map((s) => (
                    <option key={s.subcategoryId} value={s.subcategoryId}>
                      {s.name}
                    </option>
                  ))}
                </FormSelect>
              )}
            />
          </div>

          <div className="form-grid">
            <Controller
              name="amount"
              control={control}
              rules={{ required: 'Valor obrigatório' }}
              render={({ field }) => (
                <MoneyInput
                  label="Valor *"
                  error={errors.amount?.message}
                  {...field}
                />
              )}
            />

            <Controller
              name="paymentMethod"
              control={control}
              rules={{ required: 'Forma de pagamento obrigatória' }}
              render={({ field }) => (
                <FormSelect
                  label="Forma de pagamento *"
                  error={errors.paymentMethod?.message}
                  {...field}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </FormSelect>
              )}
            />
          </div>

          <div className="form-grid">
            <Controller
              name="accountId"
              control={control}
              rules={{ required: 'Conta obrigatória' }}
              render={({ field }) => (
                <FormSelect
                  label="Conta *"
                  error={errors.accountId?.message}
                  {...field}
                >
                  {accounts.map((a) => (
                    <option key={a.accountId} value={a.accountId}>
                      {a.name}
                    </option>
                  ))}
                </FormSelect>
              )}
            />

            <div className="flex flex-col gap-1.5">
              <span className="form-label">Dia de pagamento/recebimento *</span>
              <input
                type="number"
                min={1}
                max={31}
                className="rounded-md border border-border bg-card px-3 py-2 text-sm text-text outline-none transition-colors focus:border-primary"
                {...register('day', { required: true, min: 1, max: 31 })}
              />
            </div>
          </div>

          <div className="form-grid">
            <div className="flex flex-col gap-1.5">
              <span className="form-label">Mês de início *</span>
              <input
                type="month"
                className="rounded-md border border-border bg-card px-3 py-2 text-sm text-text outline-none transition-colors focus:border-primary"
                {...register('startMonth', { required: true })}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="form-label">Mês final {!isRecurring && '*'}</span>
              <input
                type="month"
                disabled={isRecurring}
                className="rounded-md border border-border bg-card px-3 py-2 text-sm text-text outline-none transition-colors focus:border-primary disabled:opacity-50"
                {...register('endMonth')}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-[13px] text-text">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-border"
              {...register('isRecurring', {
                onChange: (e) => {
                  if (e.target.checked) {
                    setValue('endMonth', '');
                  }
                },
              })}
            />
            Cobrança recorrente (sem data final)
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="form-label">Descrição</span>
            <input
              type="text"
              maxLength={200}
              className="rounded-md border border-border bg-card px-3 py-2 text-sm text-text outline-none transition-colors focus:border-primary"
              {...register('description')}
            />
          </div>
        </form>

        <div className="flex items-center justify-between gap-3 border-t border-border px-6 py-4">
          {recurringAccount ? (
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleteRecurringAccount.isPending}
              className="text-[13px] font-semibold text-danger transition-opacity hover:opacity-80 disabled:opacity-40"
            >
              Excluir cadastro
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-3">
            <button type="button" onClick={onClose} className="btn-ghost-border">
              Cancelar
            </button>
            <button
              type="submit"
              form="create-recurring-account-form"
              disabled={saveRecurringAccount.isPending}
              className="btn-primary"
            >
              {saveRecurringAccount.isPending && <Spinner size={12} />}
              Salvar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
