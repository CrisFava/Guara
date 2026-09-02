import { formatMonthYear } from 'frontend-shared/formatters/formatDate';

import type { Transaction } from '@/models/finance.model';

export interface MonthForecast {
  monthKey: string;
  monthLabel: string;
  monthStart: number;
  isFuture: boolean;
  receitaRealizado: number;
  despesaRealizado: number;
  receitaPrevisto: number;
  despesaPrevisto: number;
}

function monthKeyOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Agrupa transações por mês de competência (`accrualDate`), de `monthsBack` meses atrás
 * até `monthsForward` meses à frente (ambos inclusivos do mês corrente).
 */
export function groupTransactionsByMonth(
  transactions: Transaction[],
  monthsBack: number,
  monthsForward: number,
): MonthForecast[] {
  const now = new Date();
  const currentMonthStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    1,
  ).getTime();

  const months: MonthForecast[] = [];
  for (let i = -monthsBack; i <= monthsForward; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const monthStart = d.getTime();
    months.push({
      monthKey: monthKeyOf(monthStart),
      monthLabel: formatMonthYear(monthStart),
      monthStart,
      isFuture: monthStart > currentMonthStart,
      receitaRealizado: 0,
      despesaRealizado: 0,
      receitaPrevisto: 0,
      despesaPrevisto: 0,
    });
  }

  const byKey = new Map(months.map((m) => [m.monthKey, m]));

  for (const t of transactions) {
    const bucket = byKey.get(monthKeyOf(t.accrualDate));
    if (!bucket) {
      continue;
    }
    const realizado = t.status === 'realizado';
    if (t.type === 'entrada') {
      if (realizado) {
        bucket.receitaRealizado += t.amount;
      } else {
        bucket.receitaPrevisto += t.amount;
      }
    } else if (realizado) {
      bucket.despesaRealizado += t.amount;
    } else {
      bucket.despesaPrevisto += t.amount;
    }
  }

  return months;
}
