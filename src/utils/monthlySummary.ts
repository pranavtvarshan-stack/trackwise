import { Account, Category, Transaction } from '../types';
import { computeAccountBalances, computeTotals, sortAccounts, sumBalances } from './accounts';
import { spendByCategory } from './shares';

export interface MonthlySummary {
  month: string; // YYYY-MM
  income: number;
  expense: number;
  net: number;
  savingsRate: number | null; // null without income
  count: number;
  categories: { id: string; name: string; amount: number; percent: number }[];
  accounts: { id: string; name: string; balance: number }[];
  totalBalance: number;
  /** A finished month shows balances as they were at its end. */
  isCurrentMonth: boolean;
}

/** Months with entries, newest first, always including the current one. */
export function summaryMonths(transactions: Transaction[], today: string): string[] {
  const current = today.slice(0, 7);
  const months = new Set(transactions.filter((t) => !t.isDeleted).map((t) => t.date.slice(0, 7)));
  return [...months.add(current)].filter((m) => m <= current).sort().reverse();
}

export function buildMonthlySummary(
  month: string,
  today: string,
  data: { transactions: Transaction[]; accounts: Account[]; categories: Category[] }
): MonthlySummary {
  const isCurrentMonth = month === today.slice(0, 7);
  const transactions = data.transactions.filter((t) => !t.isDeleted && t.date.startsWith(month));
  const { income, expense, net } = computeTotals(transactions);
  const names = new Map(data.categories.map((c) => [c.id, c.name]));
  // The current month shows the same balances as the rest of the app
  const balances = computeAccountBalances(
    data.accounts,
    isCurrentMonth ? data.transactions : data.transactions.filter((t) => t.date.slice(0, 7) <= month)
  );
  return {
    month,
    income,
    expense,
    net,
    savingsRate: income > 0 ? Math.round((net / income) * 100) : null,
    count: transactions.length,
    categories: [...spendByCategory(transactions)]
      .filter(([, amount]) => amount > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([id, amount]) => ({ id, name: names.get(id) ?? 'Uncategorized', amount, percent: Math.round((amount / expense) * 100) })),
    accounts: sortAccounts(data.accounts.filter((a) => !a.isDeleted))
      .map((a) => ({ id: a.id, name: a.name, balance: balances.get(a.id) ?? 0, isArchived: a.isArchived }))
      .filter((a) => !a.isArchived || a.balance !== 0)
      .map(({ id, name, balance }) => ({ id, name, balance })),
    totalBalance: sumBalances(balances),
    isCurrentMonth,
  };
}
