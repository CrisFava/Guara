import { useSuspenseQuery } from '@tanstack/react-query';
import { formatCurrency } from 'frontend-shared/formatters/formatCurrency';
import { useMemo, useState } from 'react';
import { toast } from 'react-toastify';

import { FinanceTransactionsTab } from '@/components/finances/transactions-tab.component';
import { FormSelect } from '@/components/ui/form-select.component';
import { Spinner } from '@/components/ui/spinner.component';
import {
  financeAccountsQueryOptions,
  proLaboreSettingsQueryOptions,
  transactionsQueryOptions,
  useSaveProLaboreSettingsMutation,
} from '@/queries/finance.queries';

function currentMonthEstimate(
  transactions: { type: string; status: string; category: string; amount: number; accrualDate: number }[],
  percentage: number,
): number {
  const now = new Date();
  const startOfMonth = new Date(
    now.getFullYear(),
    now.getMonth(),
    1,
  ).getTime();
  const startOfNextMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    1,
  ).getTime();

  const inMonth = transactions.filter(
    (t) =>
      t.status === 'realizado' &&
      t.accrualDate >= startOfMonth &&
      t.accrualDate < startOfNextMonth,
  );
  const receitas = inMonth
    .filter((t) => t.type === 'entrada')
    .reduce((sum, t) => sum + t.amount, 0);
  const despesas = inMonth
    .filter((t) => t.type === 'saida' && t.category !== 'proLabore')
    .reduce((sum, t) => sum + t.amount, 0);
  const lucro = Math.max(0, receitas - despesas);
  return lucro * (percentage / 100);
}

export function ProLaboreTab() {
  const { data: settings } = useSuspenseQuery(proLaboreSettingsQueryOptions());
  const { data: accounts } = useSuspenseQuery(financeAccountsQueryOptions());
  const { data: transactions } = useSuspenseQuery(transactionsQueryOptions());

  const saveSettings = useSaveProLaboreSettingsMutation();

  const [original, setOriginal] = useState({
    percentage: settings.percentage ?? '',
    accountId: settings.accountId ?? '',
    dueDay: settings.dueDay ?? '',
  });
  const [percentage, setPercentage] = useState(original.percentage);
  const [accountId, setAccountId] = useState(original.accountId);
  const [dueDay, setDueDay] = useState(original.dueDay);
  const [isSaving, setIsSaving] = useState(false);

  const dirty =
    percentage !== original.percentage ||
    accountId !== original.accountId ||
    dueDay !== original.dueDay;

  const estimate = useMemo(
    () => currentMonthEstimate(transactions, Number(percentage) || 0),
    [transactions, percentage],
  );

  const handleCancel = () => {
    setPercentage(original.percentage);
    setAccountId(original.accountId);
    setDueDay(original.dueDay);
  };

  const handleSave = async () => {
    if (!percentage || !accountId || !dueDay) {
      toast.error('Preencha percentual, conta e dia de vencimento.');
      return;
    }
    setIsSaving(true);
    try {
      const saved = await saveSettings.mutateAsync({
        percentage: Number(percentage),
        accountId,
        dueDay: Number(dueDay),
      });
      const fresh = {
        percentage: saved.percentage ?? '',
        accountId: saved.accountId ?? '',
        dueDay: saved.dueDay ?? '',
      };
      setOriginal(fresh);
      setPercentage(fresh.percentage);
      setAccountId(fresh.accountId);
      setDueDay(fresh.dueDay);
      toast.success('Configurações salvas!');
    } catch {
      toast.error('Não foi possível salvar. Tente novamente.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-[15px] font-bold text-text">
          Configuração de pró-labore
        </h2>
        <p className="mt-1 text-[12px] text-text-muted">
          Todo dia 1, o sistema fecha o mês anterior e gera automaticamente
          uma Conta a Pagar de pró-labore: o percentual configurado abaixo
          aplicado sobre o lucro realizado do mês (receitas recebidas menos
          despesas pagas).
        </p>

        <div className="form-grid mt-4">
          <div className="flex flex-col gap-1.5">
            <span className="form-label">Percentual sobre o lucro (%) *</span>
            <input
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={percentage}
              onChange={(e) =>
                setPercentage(e.target.value === '' ? '' : Number(e.target.value))
              }
              className="rounded-md border border-border bg-card px-3 py-2 text-sm text-text outline-none transition-colors focus:border-primary"
            />
          </div>

          <FormSelect label="Conta *" value={accountId} onChange={setAccountId}>
            <option value="">— nenhuma —</option>
            {accounts.map((account) => (
              <option key={account.accountId} value={account.accountId}>
                {account.name}
              </option>
            ))}
          </FormSelect>

          <div className="flex flex-col gap-1.5">
            <span className="form-label">Dia de vencimento *</span>
            <input
              type="number"
              min={1}
              max={31}
              value={dueDay}
              onChange={(e) =>
                setDueDay(e.target.value === '' ? '' : Number(e.target.value))
              }
              className="rounded-md border border-border bg-card px-3 py-2 text-sm text-text outline-none transition-colors focus:border-primary"
            />
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleCancel}
            disabled={!dirty || isSaving}
            className="btn-ghost-border"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!dirty || isSaving}
            className="btn-primary"
          >
            {isSaving && <Spinner size={12} />}
            Salvar
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-[13px] font-bold text-text">
          Estimativa do mês corrente
        </h2>
        <p className="mt-1 text-[11px] text-text-muted">
          Baseada só no que já foi realizado até agora — muda até o
          fechamento do mês, quando o valor oficial é gerado.
        </p>
        <p className="mt-2 text-2xl font-black text-text">
          {formatCurrency(estimate)}
        </p>
      </div>

      <div>
        <h2 className="mb-3 text-[15px] font-bold text-text">Histórico</h2>
        <FinanceTransactionsTab presetCategory="proLabore" />
      </div>
    </div>
  );
}
