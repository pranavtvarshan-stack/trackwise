import { getDaysInMonth, parseISO } from 'date-fns';
import { Budget, Transaction } from '../types';
import { roundMoney } from './formatters';
import { spendByCategory } from './shares';

/**
 * The overall cap is saved as a budget with this in place of a category, so it needs no new storage
 * or Sheet columns. The fixed record ID makes copies from two devices merge into one.
 */
export const OVERALL_CATEGORY = '__overall__';
export const OVERALL_BUDGET_ID = 'budget_overall';
export const isOverall = (b: Budget): boolean => b.categoryId === OVERALL_CATEGORY;

/** The user's own spending in one month ("2026-12"), in total and per category. */
export function monthSpending(transactions: Transaction[], month: string): { total: number; byCategory: Map<string, number> } {
  const byCategory = spendByCategory(transactions.filter((t) => t.date.startsWith(month)));
  return { total: roundMoney([...byCategory.values()].reduce((sum, n) => sum + n, 0)), byCategory };
}

/** What is left to spend: of the overall cap if there is one, otherwise of all category budgets together. */
export function monthBudget(
  budgets: Budget[],
  cap: Budget | undefined,
  spending: { total: number; byCategory: Map<string, number> }
): { limit: number; spent: number; remaining: number; isCap: boolean } | null {
  if (!cap && budgets.length === 0) return null;
  const limit = cap ? cap.monthlyLimit : roundMoney(budgets.reduce((sum, b) => sum + b.monthlyLimit, 0));
  const spent = cap
    ? spending.total
    : roundMoney(budgets.reduce((sum, b) => sum + (spending.byCategory.get(b.categoryId) ?? 0), 0));
  return { limit, spent, remaining: roundMoney(limit - spent), isCap: Boolean(cap) };
}

/** Days left in the month, counting today. */
export const daysLeftInMonth = (today: string): number => getDaysInMonth(parseISO(today)) - Number(today.slice(8, 10)) + 1;

/** An even share of what is left for each remaining day. Never below 0, and rounded down so it always fits. */
export const safeToSpend = (remaining: number, today: string): number =>
  Math.max(0, Math.floor(roundMoney((remaining / daysLeftInMonth(today)) * 100)) / 100);
