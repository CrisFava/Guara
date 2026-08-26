import { useSuspenseQuery } from '@tanstack/react-query';
import { formatCurrency } from 'frontend-shared/formatters/formatCurrency';
import { useMemo, useState } from 'react';

import { transactionsQueryOptions } from '@/queries/finance.queries';
import type { MonthForecast } from '@/utils/finance-forecast.util';
import { groupTransactionsByMonth } from '@/utils/finance-forecast.util';

const MONTHS_BACK = 5;
const MONTHS_FORWARD = 6;

const CHART_HEIGHT = 200;
const BAR_MAX_WIDTH = 20;
const BAR_GAP = 2;
const GROUP_GAP = 18;
const AXIS_LABEL_HEIGHT = 24;

/** Arredonda pra cima pro próximo "número redondo" (1, 2, 2.5, 5 ou 10 × potência de 10). */
function niceMax(value: number): number {
  if (value <= 0) {
    return 100;
  }
  const exponent = Math.floor(Math.log10(value));
  const magnitude = 10 ** exponent;
  const fraction = value / magnitude;
  const niceFraction =
    fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return niceFraction * magnitude;
}

interface HoverInfo {
  monthIndex: number;
  series: 'receita' | 'despesa';
  x: number;
  y: number;
}

export function FinanceOverviewTab() {
  const { data: transactions } = useSuspenseQuery(transactionsQueryOptions());

  const months = useMemo(
    () => groupTransactionsByMonth(transactions, MONTHS_BACK, MONTHS_FORWARD),
    [transactions],
  );

  const [hover, setHover] = useState<HoverInfo | null>(null);

  const totals = months.map((m) => ({
    receita: m.receitaRealizado + m.receitaPrevisto,
    despesa: m.despesaRealizado + m.despesaPrevisto,
  }));
  const maxValue = niceMax(
    Math.max(...totals.map((t) => Math.max(t.receita, t.despesa)), 0),
  );
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxValue * f));

  const groupWidth = 2 * BAR_MAX_WIDTH + BAR_GAP;
  const chartWidth = months.length * (groupWidth + GROUP_GAP);
  const plotHeight = CHART_HEIGHT - AXIS_LABEL_HEIGHT;

  const scaleY = (value: number) => (value / maxValue) * plotHeight;

  const totalReceita = totals.reduce((sum, t) => sum + t.receita, 0);
  const totalDespesa = totals.reduce((sum, t) => sum + t.despesa, 0);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div className="dashboard-card rounded-2xl border border-border bg-card p-5">
        <h2 className="text-[15px] font-bold text-text">Receitas x Despesas</h2>
        <p className="mt-0.5 text-[11px] text-text-muted">
          Últimos {MONTHS_BACK} meses e previsão dos próximos {MONTHS_FORWARD} —
          inclui contratos, cadastros recorrentes e pró-labore
        </p>

        <div className="mb-3 mt-4 flex items-center gap-4 text-[12px]">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-chart-receita" />
            <span className="text-text-sub">
              Receita · {formatCurrency(totalReceita)}
            </span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-chart-despesa" />
            <span className="text-text-sub">
              Despesa · {formatCurrency(totalDespesa)}
            </span>
          </span>
        </div>

        <div className="relative w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartWidth + 48} ${CHART_HEIGHT}`}
            width={chartWidth + 48}
            height={CHART_HEIGHT}
            className="max-w-none"
          >
            {/* Gridlines */}
            {ticks.map((tick) => {
              const y = plotHeight - scaleY(tick);
              return (
                <g key={tick}>
                  <line
                    x1={40}
                    x2={chartWidth + 40}
                    y1={y}
                    y2={y}
                    stroke="var(--color-border)"
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={y + 3}
                    fontSize={9}
                    fill="var(--color-text-muted)"
                  >
                    {tick >= 1000 ? `${Math.round(tick / 1000)}k` : tick}
                  </text>
                </g>
              );
            })}

            {/* Baseline */}
            <line
              x1={40}
              x2={chartWidth + 40}
              y1={plotHeight}
              y2={plotHeight}
              stroke="var(--color-border)"
              strokeWidth={1}
            />

            {months.map((m, i) => {
              const groupX = 40 + i * (groupWidth + GROUP_GAP);
              const receita = totals[i].receita;
              const despesa = totals[i].despesa;
              const receitaH = scaleY(receita);
              const despesaH = scaleY(despesa);
              const opacity = m.isFuture ? 0.45 : 1;

              return (
                <g key={m.monthKey}>
                  <rect
                    x={groupX}
                    y={plotHeight - receitaH}
                    width={BAR_MAX_WIDTH}
                    height={Math.max(receitaH, 0)}
                    rx={4}
                    fill="var(--color-chart-receita)"
                    opacity={opacity}
                  />
                  <rect
                    x={groupX + BAR_MAX_WIDTH + BAR_GAP}
                    y={plotHeight - despesaH}
                    width={BAR_MAX_WIDTH}
                    height={Math.max(despesaH, 0)}
                    rx={4}
                    fill="var(--color-chart-despesa)"
                    opacity={opacity}
                  />

                  {/* Hit targets maiores que a marca, pra hover */}
                  <rect
                    x={groupX - 1}
                    y={0}
                    width={BAR_MAX_WIDTH + 2}
                    height={plotHeight}
                    fill="transparent"
                    onMouseEnter={() =>
                      setHover({
                        monthIndex: i,
                        series: 'receita',
                        x: groupX + BAR_MAX_WIDTH / 2,
                        y: plotHeight - receitaH,
                      })
                    }
                    onMouseLeave={() => setHover(null)}
                  />
                  <rect
                    x={groupX + BAR_MAX_WIDTH + BAR_GAP - 1}
                    y={0}
                    width={BAR_MAX_WIDTH + 2}
                    height={plotHeight}
                    fill="transparent"
                    onMouseEnter={() =>
                      setHover({
                        monthIndex: i,
                        series: 'despesa',
                        x: groupX + BAR_MAX_WIDTH + BAR_GAP + BAR_MAX_WIDTH / 2,
                        y: plotHeight - despesaH,
                      })
                    }
                    onMouseLeave={() => setHover(null)}
                  />

                  <text
                    x={groupX + BAR_MAX_WIDTH + BAR_GAP / 2}
                    y={CHART_HEIGHT - 6}
                    fontSize={9}
                    textAnchor="middle"
                    fill="var(--color-text-muted)"
                  >
                    {m.monthLabel.slice(0, 2)}/{m.monthLabel.slice(3)}
                  </text>
                </g>
              );
            })}
          </svg>

          {hover && (
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[11px] shadow-lg"
              style={{
                left: hover.x + 8,
                top: Math.max(hover.y - 8, 0),
              }}
            >
              <p className="font-semibold text-text">
                {months[hover.monthIndex].monthLabel}
              </p>
              <p className="text-text-sub">
                {hover.series === 'receita' ? 'Receita' : 'Despesa'}:{' '}
                {formatCurrency(
                  hover.series === 'receita'
                    ? totals[hover.monthIndex].receita
                    : totals[hover.monthIndex].despesa,
                )}
              </p>
            </div>
          )}
        </div>
      </div>

      <ForecastTable months={months} />
    </div>
  );
}

function ForecastTable({ months }: { months: MonthForecast[] }) {
  return (
    <div className="dashboard-card overflow-hidden rounded-2xl border border-border bg-card">
      <div className="border-b border-border px-5 py-4">
        <h2 className="text-[15px] font-bold text-text">
          Valores agendados por mês
        </h2>
        <p className="text-[11px] text-text-muted">
          Contas a Receber e a Pagar ainda não realizadas (previsto + atrasado),
          por competência.
        </p>
      </div>
      <div className="max-h-80 overflow-y-auto overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border text-left text-text-muted">
              <th className="px-5 py-2.5 font-semibold">Mês</th>
              <th className="px-5 py-2.5 font-semibold">A receber</th>
              <th className="px-5 py-2.5 font-semibold">A pagar</th>
              <th className="px-5 py-2.5 font-semibold">Saldo projetado</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => {
              const saldo = m.receitaPrevisto - m.despesaPrevisto;
              return (
                <tr
                  key={m.monthKey}
                  className="border-b border-border/60 transition-colors last:border-0 hover:bg-bg"
                >
                  <td className="px-5 py-3 font-semibold text-text">
                    {m.monthLabel}
                  </td>
                  <td className="px-5 py-3 tabular-nums text-text">
                    {formatCurrency(m.receitaPrevisto)}
                  </td>
                  <td className="px-5 py-3 tabular-nums text-text">
                    {formatCurrency(m.despesaPrevisto)}
                  </td>
                  <td className="px-5 py-3 font-semibold tabular-nums text-text">
                    <span className="inline-flex items-center gap-1.5">
                      {saldo < 0 && (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" />
                      )}
                      {formatCurrency(saldo)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
