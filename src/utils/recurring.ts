import {
  addDays, addMonths, addWeeks, addYears, differenceInCalendarDays, format, getDaysInMonth, isLastDayOfMonth, parseISO, setDate,
} from 'date-fns';
import { RecurringTransaction, SkippedCycles, Transaction } from '../types';
import { bump } from './accounts';
import { normalizePaymentMethod } from './formatters';

const ADD = { daily: addDays, weekly: addWeeks, monthly: addMonths, yearly: addYears };
/** Stops a daily item with a mistyped year from producing an endless list. */
const MAX_CYCLES = 1000;

type Due = Pick<RecurringTransaction, 'nextDueDate' | 'frequency' | 'billDay'>;
type Ending = Due & Pick<RecurringTransaction, 'endDate' | 'paymentsLeft'>;

/**
 * The day of the month the bill is really due on. A bill for the 31st is due on 28 Feb, and `billDay`
 * remembers the 31. It no longer counts if the date was changed to something else, for example in the Sheet.
 */
export function billDayOf({ nextDueDate, frequency, billDay }: Due): number {
  const date = parseISO(nextDueDate);
  const day = date.getDate();
  const isMonthEnd = (frequency === 'monthly' || frequency === 'yearly') && isLastDayOfMonth(date);
  return isMonthEnd && billDay && billDay > day ? billDay : day;
}

/** The due date a number of cycles later. In a month that is too short, that is its last day. */
export function dueAfter(item: Due, cycles: number): string {
  let date = ADD[item.frequency](parseISO(item.nextDueDate), cycles);
  if (item.frequency === 'monthly' || item.frequency === 'yearly') {
    date = setDate(date, Math.min(billDayOf(item), getDaysInMonth(date)));
  }
  return format(date, 'yyyy-MM-dd');
}

/** Moves the due date on, and remembers the real day if the new month is too short for it. */
function moveDue(item: Due, cycles: number): Pick<RecurringTransaction, 'nextDueDate' | 'billDay'> {
  const nextDueDate = dueAfter(item, cycles);
  const day = billDayOf(item);
  const isShortMonth = (item.frequency === 'monthly' || item.frequency === 'yearly') && Number(nextDueDate.slice(8)) < day;
  return { nextDueDate, billDay: isShortMonth ? day : undefined };
}

/** Whether the item still has the cycle that is this many after the current one. Always true if it never ends. */
export const hasCycle = (item: Ending, cycles: number): boolean =>
  (item.paymentsLeft === undefined || cycles < item.paymentsLeft) && (!item.endDate || dueAfter(item, cycles) <= item.endDate);

/** True once an item that ends, such as a loan, has had its last payment. */
export const isFinished = (item: Ending): boolean => !hasCycle(item, 0);

/** Counted in totals, forecasts and reminders. */
export const isLive = (item: RecurringTransaction): boolean => !item.isDeleted && item.active && !isFinished(item);

/** How many payments are left and when the last one is due. Null if it never ends, is finished, or ends too far ahead to count. */
export function remainingPayments(item: Ending): { count: number; last: string } | null {
  if ((item.paymentsLeft === undefined && !item.endDate) || isFinished(item)) return null;
  let count = 1;
  while (count < MAX_CYCLES && hasCycle(item, count)) count++;
  return hasCycle(item, count) ? null : { count, last: dueAfter(item, count - 1) };
}

/** Every due date up to and including today, oldest first. Empty for paused and finished items. */
export function dueDates(item: RecurringTransaction, today: string): string[] {
  const dates: string[] = [];
  if (item.isDeleted || !item.active) return dates;
  while (dates.length < MAX_CYCLES && hasCycle(item, dates.length)) {
    const date = dueAfter(item, dates.length);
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
  if (!canLog(item) || isFinished(item)) return { item, transactions: [] };
  const due = dueDates(item, today);
  const dates = due.length === 0 ? [item.nextDueDate > today ? today : item.nextDueDate] : mode === 'all' ? due : [due[0]];
  const isTransfer = item.type === 'transfer';
  return {
    item: bump(
      item,
      {
        ...moveDue(item, dates.length),
        skip: undefined,
        ...(item.paymentsLeft !== undefined && { paymentsLeft: item.paymentsLeft - dates.length }),
      },
      now
    ),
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

type DueChanges = Pick<RecurringTransaction, 'nextDueDate' | 'billDay' | 'skip'>;

/** Moves the due date on without logging anything. A set number of payments stays the same, so it ends later. */
export function skipChanges(item: RecurringTransaction, cycles: number): DueChanges {
  const before = currentSkip(item);
  const moved = moveDue(item, cycles);
  return {
    ...moved,
    skip: { from: before?.from ?? item.nextDueDate, to: moved.nextDueDate, cycles: (before?.cycles ?? 0) + cycles },
  };
}

/** Goes back to the due date from before the skip. */
export function undoSkipChanges(item: RecurringTransaction): DueChanges {
  const skipped = currentSkip(item);
  if (!skipped) return { nextDueDate: item.nextDueDate, billDay: item.billDay, skip: undefined };
  const day = billDayOf(item);
  const from = parseISO(skipped.from);
  const wasShortMonth = item.frequency !== 'daily' && item.frequency !== 'weekly' && isLastDayOfMonth(from) && day > from.getDate();
  return { nextDueDate: skipped.from, billDay: wasShortMonth ? day : undefined, skip: undefined };
}

/** A resumed bill starts from its next due date, so the paused months are not overdue. */
export function resumeChanges(item: RecurringTransaction, today: string): Pick<RecurringTransaction, 'active'> & DueChanges {
  let cycles = 0;
  while (cycles < MAX_CYCLES && dueAfter(item, cycles) < today) cycles++;
  return { active: true, ...moveDue(item, cycles), skip: undefined };
}

const REMIND_DAYS = 3;

/** True from 3 days before a skipped bill is due again. A daily one is mentioned only on the day. */
export function isRestarting(item: RecurringTransaction, today: string): boolean {
  if (!isLive(item) || !currentSkip(item)) return false;
  const days = differenceInCalendarDays(parseISO(item.nextDueDate), parseISO(today));
  return days >= 0 && days <= (item.frequency === 'daily' ? 0 : REMIND_DAYS);
}
