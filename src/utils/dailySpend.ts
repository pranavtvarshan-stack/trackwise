import { addDays, format, parseISO, startOfWeek } from 'date-fns';
import { RecurringTransaction, Transaction } from '../types';
import { roundMoney } from './formatters';
import { calendarBills } from './ics';
import { monthEnd } from './period';
import { dueAfter, hasCycle } from './recurring';
import { ownAmount } from './shares';

const iso = (date: Date) => format(date, 'yyyy-MM-dd');
const MAX_CYCLES = 1000;

/** The user's own spending per date. Loans and transfers are not spending. */
export function spendByDay(transactions: Transaction[]): Map<string, number> {
  const days = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.isDeleted || tx.loan) continue;
    days.set(tx.date, roundMoney((days.get(tx.date) ?? 0) + ownAmount(tx)));
  }
  return days;
}

/** The seven dates of the week, Monday first. */
export function weekOf(date: string): string[] {
  const monday = startOfWeek(parseISO(date), { weekStartsOn: 1 });
  return Array.from({ length: 7 }, (_, i) => iso(addDays(monday, i)));
}

/** Every date of a month (YYYY-MM), after a null for each weekday before the 1st. */
export function monthDays(month: string): (string | null)[] {
  const first = `${month}-01`;
  const blanks = weekOf(first).indexOf(first);
  const count = Number(monthEnd(month).slice(8));
  return [...Array<null>(blanks).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
}

/** Bills due from one date to another, by date. */
export function billsByDay(recurring: RecurringTransaction[], from: string, to: string): Map<string, RecurringTransaction[]> {
  const days = new Map<string, RecurringTransaction[]>();
  for (const item of calendarBills(recurring)) {
    for (let i = 0; i < MAX_CYCLES && hasCycle(item, i); i++) {
      const due = dueAfter(item, i);
      if (due > to) break;
      if (due >= from) days.set(due, [...(days.get(due) ?? []), item]);
    }
  }
  return days;
}
