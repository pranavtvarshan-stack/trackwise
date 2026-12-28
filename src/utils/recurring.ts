import { addDays, addMonths, addWeeks, addYears, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { RecurringTransaction, SkippedCycles, Transaction } from '../types';
import { bump } from './accounts';
import { normalizePaymentMethod } from './formatters';

type Frequency = RecurringTransaction['frequency'];
const ADD = { daily: addDays, weekly: addWeeks, monthly: addMonths, yearly: addYears };
/** Stops a daily item with a mistyped year from producing an endless list. */
const MAX_CYCLES = 1000;

/** The due date a number of cycles later. Counted from one date, so 31 Jan gives 28 Feb and then 31 Mar. */
export const advanceDate = (date: string, frequency: Frequency, cycles = 1): string =>
  format(ADD[frequency](parseISO(date), cycles), 'yyyy-MM-dd');

/** Every due date up to and including today, oldest first. Empty for paused items. */
export function dueDates(item: RecurringTransaction, today: string): string[] {
  const dates: string[] = [];
  if (item.isDeleted || !item.active) return dates;
  while (dates.length < MAX_CYCLES) {
    const date = advanceDate(item.nextDueDate, item.frequency, dates.length);
    if (date > today) break;
    dates.push(date);
  }
  return dates;
}

/** False for a transfer that has lost its destination, which must be chosen again first. */
export const canLog = (item: RecurringTransaction): boolean =>
  item.type !== 'transfer' || Boolean(item.transferToAccountId && item.transferToAccountId !== item.accountId);

/** Average cost or income per month. */
export function monthlyAmount(item: RecurringTransaction): number {
  if (item.frequency === 'daily') return item.amount * 30;
  if (item.frequency === 'weekly') return item.amount * 4.33;
  if (item.frequency === 'yearly') return item.amount / 12;
  return item.amount;
}

/**
 * Logs one cycle, or every overdue one, and moves the due date on by as many.
 * An item paid before it is due is dated today, so nothing lands in the future.
 */
export function logCycles(
  item: RecurringTransaction,
  mode: 'one' | 'all',
  today: string,
  now: string,
  newId: () => string
): { item: RecurringTransaction; transactions: Transaction[] } {
  if (!canLog(item)) return { item, transactions: [] };
  const due = dueDates(item, today);
  const dates = due.length === 0 ? [item.nextDueDate > today ? today : item.nextDueDate] : mode === 'all' ? due : [due[0]];
  const isTransfer = item.type === 'transfer';
  return {
    item: bump(item, { nextDueDate: advanceDate(item.nextDueDate, item.frequency, dates.length), skip: undefined }, now),
    transactions: dates.map((date) => ({
      id: newId(),
      title: `${item.title} (Recurring)`,
      amount: item.amount,
      type: item.type,
      categoryId: isTransfer ? '' : item.categoryId,
      date,
      accountId: item.accountId,
      transferToAccountId: isTransfer ? item.transferToAccountId : undefined,
      paymentMethod: normalizePaymentMethod(item.paymentMethod),
      notes: item.notes || 'Auto-generated recurring payment',
      recurringId: item.id,
      createdAt: now,
      updatedAt: now,
      isDeleted: false,
      rev: 1,
      syncStatus: 'pending' as const,
    })),
  };
}

// ── Skipping and pausing ─────────────────────────────────────────────────────

/** The skip that led to the current due date. Null once the bill is logged or its date is edited. */
export const currentSkip = (item: RecurringTransaction): SkippedCycles | null =>
  item.skip && item.skip.to === item.nextDueDate ? item.skip : null;

/** Moves the due date on without logging anything. Skipping again adds to the first skip. */
export function skipChanges(item: RecurringTransaction, cycles: number): Pick<RecurringTransaction, 'nextDueDate' | 'skip'> {
  const before = currentSkip(item);
  const from = before?.from ?? item.nextDueDate;
  const total = (before?.cycles ?? 0) + cycles;
  const to = advanceDate(from, item.frequency, total);
  return { nextDueDate: to, skip: { from, to, cycles: total } };
}

/** A resumed bill starts from its next due date, so the paused months are not overdue. */
export function resumeChanges(item: RecurringTransaction, today: string): Pick<RecurringTransaction, 'active' | 'nextDueDate' | 'skip'> {
  let cycles = 0;
  while (cycles < MAX_CYCLES && advanceDate(item.nextDueDate, item.frequency, cycles) < today) cycles++;
  return { active: true, nextDueDate: advanceDate(item.nextDueDate, item.frequency, cycles), skip: undefined };
}

const REMIND_DAYS = 3;

/** True from 3 days before a skipped bill is due again. A daily one is mentioned only on the day. */
export function isRestarting(item: RecurringTransaction, today: string): boolean {
  if (item.isDeleted || !item.active || !currentSkip(item)) return false;
  const days = differenceInCalendarDays(parseISO(item.nextDueDate), parseISO(today));
  return days >= 0 && days <= (item.frequency === 'daily' ? 0 : REMIND_DAYS);
}
