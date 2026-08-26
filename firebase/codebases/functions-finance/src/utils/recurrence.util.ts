/** Teto de meses gerados quando uma recorrência não tem data final. */
export const OPEN_ENDED_HORIZON_MONTHS = 24;

/**
 * Soma `months` meses de calendário a um timestamp em millis, clampando o dia
 * ao último dia válido do mês de destino (ex.: 31/jan + 1 mês -> 28/fev, não 03/mar).
 */
export function addMonths(millis: number, months: number): number {
  const d = new Date(millis);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDayOfTargetMonth = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(day, lastDayOfTargetMonth));
  return d.getTime();
}

/** Divide `amount` (em unidades monetárias) em `count` parcelas com centavos inteiros, resto na última parcela. */
export function splitAmount(amount: number, count: number): number[] {
  const totalCents = Math.round(amount * 100);
  const baseCents = Math.floor(totalCents / count);
  const shares = new Array<number>(count).fill(baseCents / 100);
  shares[count - 1] = (totalCents - baseCents * (count - 1)) / 100;
  return shares;
}

/** Quantidade de ocorrências recorrentes: até `recurrenceEndDate` se informada (teto de 24, igual ao parcelado), senão um horizonte padrão de 12 meses. */
export function computeRecurringCount(dueDate: number, endDate?: number): number {
  if (!endDate) {
    return 12;
  }
  const d1 = new Date(dueDate);
  const d2 = new Date(endDate);
  const months =
    (d2.getUTCFullYear() - d1.getUTCFullYear()) * 12 +
    (d2.getUTCMonth() - d1.getUTCMonth()) +
    1;
  return Math.min(24, Math.max(1, months));
}

/** Dia clampeado ao último dia válido do mês de `monthStartMs`. Espelha o helper equivalente do frontend (create-account-modal). */
export function dueDateForMonth(monthStartMs: number, day: number): number {
  const d = new Date(monthStartMs);
  const lastDay = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), Math.min(day, lastDay), 12);
}

/**
 * Quantidade de ocorrências mensais entre `startMonthMs` e `endMonthMs` (inclusive),
 * ou `OPEN_ENDED_HORIZON_MONTHS` quando não há mês final.
 */
export function computeOccurrenceCount(
  startMonthMs: number,
  endMonthMs?: number,
): number {
  if (!endMonthMs) {
    return OPEN_ENDED_HORIZON_MONTHS;
  }
  const d1 = new Date(startMonthMs);
  const d2 = new Date(endMonthMs);
  const months =
    (d2.getUTCFullYear() - d1.getUTCFullYear()) * 12 +
    (d2.getUTCMonth() - d1.getUTCMonth()) +
    1;
  return Math.min(OPEN_ENDED_HORIZON_MONTHS, Math.max(1, months));
}
