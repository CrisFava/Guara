import type { FacebookAdAccountIntegration } from 'frontend-shared/models/meta-integration.model';

import { Badge } from '@/components/ui/badge.component';

const ACCOUNT_STATUS_LABELS: Record<number, string> = {
  1: 'Ativa',
  2: 'Desativada',
  3: 'Não confirmada',
  7: 'Em revisão',
  8: 'Pendente',
  9: 'Período de carência',
  100: 'Fechando',
  101: 'Fechada',
};

function formatBalance(value: number, currency: string) {
  try {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency,
    }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

type AdAccountsTableProps = {
  accounts: FacebookAdAccountIntegration[];
};

/**
 * Tabela somente-leitura das contas de anúncio concedidas no seletor nativo
 * da Meta ao conectar (Facebook Login for Business). Não tem fetch nem
 * seleção manual — pra atualizar a lista, a empresa reconecta a conta.
 */
export function AdAccountsTable({ accounts }: AdAccountsTableProps) {
  return (
    <div className="rounded-2xl border border-border bg-card p-6">
      <h2 className="mb-4 text-[14px] font-bold text-text">
        Contas de anúncio ({accounts.length})
      </h2>

      {accounts.length === 0 ? (
        <p className="text-[12px] text-text-sub">
          Nenhuma conta de anúncio concedida. Ao conectar (ou reconectar) o
          Facebook, escolha as contas no seletor do próprio Facebook.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-text-sub">
                <th className="pb-2 font-medium">Conta</th>
                <th className="pb-2 font-medium">Saldo</th>
                <th className="pb-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {accounts.map((account) => (
                <tr key={account.adAccountId}>
                  <td className="py-2.5 text-text">{account.name}</td>
                  <td className="py-2.5 text-text-sub">
                    {formatBalance(account.balance, account.currency)}
                  </td>
                  <td className="py-2.5">
                    <Badge
                      variant={
                        account.accountStatus === 1 ? 'success' : 'default'
                      }
                    >
                      {ACCOUNT_STATUS_LABELS[account.accountStatus] ??
                        'Desconhecido'}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
