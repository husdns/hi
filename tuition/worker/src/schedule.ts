// Pure financial logic: schedule generation and payment allocation.
// Amounts are integers (Iraqi dinar has no practical fractions).
import { addDays, addMonths, weekdayOf } from './time';

export type Frequency = 'weekly' | 'biweekly' | 'monthly';

export interface ScheduleInput {
  finalCost: number;
  count: number;
  firstAmount: number;     // 0 → split equally
  firstDueDate: string;    // YYYY-MM-DD
  weekday: number;         // 0..6, day of the following installments
  dueTime: string;         // HH:MM
  frequency: Frequency;
  rounding?: number;       // round regular installments down to this unit
}

export interface PlannedInstallment { seq: number; amount: number; due_date: string; due_time: string }

/** Splits `total` into `n` parts rounded to `unit`; the last part absorbs the remainder. */
export function splitAmount(total: number, n: number, unit = 250): number[] {
  if (n <= 0) return [];
  if (n === 1) return [total];
  let base = Math.floor(total / n / unit) * unit;
  if (base <= 0) base = Math.floor(total / n);
  const out = Array(n).fill(base);
  out[n - 1] = total - base * (n - 1);
  return out;
}

export function scheduleDates(firstDueDate: string, count: number, weekday: number, frequency: Frequency): string[] {
  const dates = [firstDueDate];
  if (count <= 1) return dates;
  if (frequency === 'monthly') {
    for (let i = 1; i < count; i++) dates.push(addMonths(firstDueDate, i));
    return dates;
  }
  const step = frequency === 'biweekly' ? 14 : 7;
  // Next occurrence of the chosen weekday strictly after the first due date.
  let delta = (weekday - weekdayOf(firstDueDate) + 7) % 7;
  if (delta === 0) delta = step;
  let d = addDays(firstDueDate, delta);
  for (let i = 1; i < count; i++) { dates.push(d); d = addDays(d, step); }
  return dates;
}

export function generateSchedule(inp: ScheduleInput): PlannedInstallment[] {
  const count = Math.max(1, Math.floor(inp.count));
  const final = Math.max(0, Math.floor(inp.finalCost));
  let amounts: number[];
  const first = Math.max(0, Math.min(Math.floor(inp.firstAmount || 0), final));
  if (count === 1) amounts = [final];
  else if (first > 0) amounts = [first, ...splitAmount(final - first, count - 1, inp.rounding ?? 250)];
  else amounts = splitAmount(final, count, inp.rounding ?? 250);
  const dates = scheduleDates(inp.firstDueDate, count, inp.weekday, inp.frequency);
  return amounts.map((amount, i) => ({ seq: i + 1, amount, due_date: dates[i], due_time: inp.dueTime }));
}

export interface AllocInstallment { id: number; seq: number; amount: number; due_date: string }
export interface AllocPayment { id: number; amount: number; paid_on: string }
export interface Allocation { id: number; paid_amount: number; is_paid: 0 | 1; paid_at: string | null }

/**
 * Applies payments (oldest first) to installments in order. An installment is
 * paid when fully covered; `paid_at` is the date of the payment that completed it.
 */
export function allocatePayments(installments: AllocInstallment[], payments: AllocPayment[]): Allocation[] {
  const inst = [...installments].sort((a, b) => a.seq - b.seq || a.due_date.localeCompare(b.due_date));
  const pays = [...payments].sort((a, b) => a.paid_on.localeCompare(b.paid_on) || a.id - b.id);
  let pi = 0, left = pays.length ? pays[0].amount : 0;
  const out: Allocation[] = [];
  for (const it of inst) {
    let paid = 0, paidAt: string | null = null;
    while (paid < it.amount && pi < pays.length) {
      const take = Math.min(left, it.amount - paid);
      paid += take; left -= take;
      if (paid >= it.amount) paidAt = pays[pi].paid_on;
      if (left === 0) { pi++; left = pi < pays.length ? pays[pi].amount : 0; }
    }
    const full = it.amount <= 0 || paid >= it.amount;
    out.push({ id: it.id, paid_amount: paid, is_paid: full ? 1 : 0, paid_at: full ? (paidAt ?? (it.amount <= 0 ? it.due_date : null)) : null });
  }
  return out;
}
