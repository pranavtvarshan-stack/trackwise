import { addMonths, differenceInCalendarMonths, isLastDayOfMonth, format, parseISO } from 'date-fns';
import { Transaction } from '../types';
import { balanceEffect } from './accounts';
import { roundMoney } from './formatters';
import { ownAmount, spendByCategory } from './shares';

export interface BalancePoint {
  month: string; // YYYY-MM
  label: string;
  balance: number;
}

/**
 * The balance at the end of each month, up to `months` of them, worked back from the balance now so
 * that the last point always matches the figure shown elsewhere. Starts one month before the first
 * transaction, which shows the opening balance.
 */
export function balanceTrend(
  transactions: Transaction[],
  accountId: string,
  balanceNow: number,
  today: string,
  months = 12
): BalancePoint[] {
  const dates = transactions.filter((t) => !t.isDeleted).map((t) => t.date);
  if (dates.length === 0) return [];
  const first = dates.reduce((a, b) => (a < b ? a : b));
  const current = parseISO(`${today.slice(0, 7)}-01`);
  const span = differenceInCalendarMonths(current, parseISO(`${first.slice(0, 7)}-01`)) + 2;
  const count = Math.min(months, Math.max(2, span));

  const thisMonth = today.slice(0, 7);
  const changes = new Map<string, number>();
  for (const tx of transactions) {
    // Anything dated after this month is already in the balance now, so it belongs to the last point
    const month = tx.date.slice(0, 7) > thisMonth ? thisMonth : tx.date.slice(0, 7);
    changes.set(month, (changes.get(month) ?? 0) + balanceEffect(tx, accountId));
  }
  const points: BalancePoint[] = [];
  let balance = balanceNow;
  for (let i = 0; i < count; i++) {
    const date = addMonths(current, -i);
    const month = format(date, 'yyyy-MM');
    points.unshift({ month, label: format(date, 'MMM yy'), balance: roundMoney(balance) });
    balance -= changes.get(month) ?? 0;
  }
  return points;
}

export interface CategoryChange {
  categoryId: string;
  amount: number;
  previous: number;
  /** Whole percent, or null when nothing was spent last month. */
  percent: number | null;
}

/**
 * This month's biggest spending categories against the same days of last month, so a month that has
 * only just begun is not compared with a whole one. The last day of a month compares both in full.
 */
export function compareWithLastMonth(transactions: Transaction[], today: string, limit = 5): CategoryChange[] {
  const month = today.slice(0, 7);
  const previousMonth = format(addMonths(parseISO(`${month}-01`), -1), 'yyyy-MM');
  const cutoff = isLastDayOfMonth(parseISO(today)) ? '31' : today.slice(8, 10);
  const spent = (key: string) =>
    spendByCategory(transactions.filter((t) => t.date.startsWith(key) && t.date.slice(8, 10) <= cutoff));
  const before = spent(previousMonth);
  return [...spent(month)]
    .filter(([, amount]) => amount > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([categoryId, amount]) => {
      const previous = before.get(categoryId) ?? 0;
      return { categoryId, amount, previous, percent: previous > 0 ? Math.round(((amount - previous) / previous) * 100) : null };
    });
}

export interface SpendGroup {
  key: string;
  name: string;
  amount: number;
  count: number;
}

/** The user's own spending added up by name. Names that differ only in case or spacing are one group. */
function groupSpending(transactions: Transaction[], namesOf: (tx: Transaction) => string[]): SpendGroup[] {
  const groups = new Map<string, SpendGroup & { date: string }>();
  for (const tx of transactions) {
    const amount = tx.isDeleted || tx.type !== 'expense' ? 0 : ownAmount(tx);
    if (amount <= 0) continue;
    const names = new Map(namesOf(tx).map((n) => n.trim().replace(/\s+/g, ' ')).filter(Boolean).map((n) => [n.toLowerCase(), n]));
    for (const [key, name] of names) {
      const group = groups.get(key) ?? { key, name, amount: 0, count: 0, date: '' };
      // The newest spelling is the one shown
      if (tx.date > group.date) Object.assign(group, { name, date: tx.date });
      group.amount = roundMoney(group.amount + amount);
      group.count++;
      groups.set(key, group);
    }
  }
  return [...groups.values()]
    .map(({ key, name, amount, count }) => ({ key, name, amount, count }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}

/** A transaction with several tags counts in full under each of them. */
export const spendByTag = (transactions: Transaction[]): SpendGroup[] => groupSpending(transactions, (t) => t.tags ?? []);

export const spendByPayee = (transactions: Transaction[]): SpendGroup[] => groupSpending(transactions, (t) => [t.title]);
