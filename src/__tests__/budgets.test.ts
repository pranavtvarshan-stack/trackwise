import { describe, expect, it } from 'vitest';
import { Budget } from '../types';
import { daysLeftInMonth, monthBudget, monthSpending, OVERALL_BUDGET_ID, OVERALL_CATEGORY, safeToSpend } from '../utils/budgets';
import { budgetsTab } from '../services/sheets/schema';
import { makeTx, NOW } from './helpers';

const budget = (categoryId: string, monthlyLimit: number): Budget => ({
  id: `b_${categoryId}`, categoryId, monthlyLimit, alertThresholdPercentage: 80, updatedAt: NOW, rev: 1, isDeleted: false,
});
const cap = { ...budget(OVERALL_CATEGORY, 5000), id: OVERALL_BUDGET_ID };
const txs = [
  makeTx({ date: '2026-12-01', amount: 1000, categoryId: 'cat_food', splits: [{ categoryId: 'cat_food', amount: 600 }, { categoryId: 'cat_travel', amount: 400 }] }),
  makeTx({ date: '2026-12-31', amount: 500, categoryId: 'cat_food', owed: [{ id: 'o', person: 'A', amount: 200 }] }),
  makeTx({ date: '2026-11-30', amount: 9999, categoryId: 'cat_food' }),
  makeTx({ date: '2026-12-10', amount: 700, type: 'transfer', transferToAccountId: 'x' }),
  makeTx({ date: '2026-12-10', amount: 700, type: 'income', categoryId: 'cat_salary' }),
];

describe('monthly budgets', () => {
  it('counts one month only, by split and own share', () => {
    const { total, byCategory } = monthSpending(txs, '2026-12');
    expect(total).toBe(1300);
    expect(Object.fromEntries(byCategory)).toEqual({ cat_food: 900, cat_travel: 400 });
    expect(monthSpending(txs, '2026-11').total).toBe(9999);
    expect(monthSpending(txs, '2026-10').total).toBe(0);
  });
  it('uses the overall cap when there is one, and category budgets otherwise', () => {
    const spending = monthSpending(txs, '2026-12');
    expect(monthBudget([budget('cat_food', 1000)], undefined, spending)).toEqual({ limit: 1000, spent: 900, remaining: 100, isCap: false });
    expect(monthBudget([budget('cat_food', 1000)], cap, spending)).toEqual({ limit: 5000, spent: 1300, remaining: 3700, isCap: true });
    expect(monthBudget([], undefined, spending)).toBeNull();
  });
  it('keeps the cap in the ordinary Budgets tab', () => {
    const row = budgetsTab.serialize(cap, { nowIso: NOW, currencySymbol: '₹', balances: new Map() });
    expect(row).toHaveLength(budgetsTab.headers.length);
    expect(budgetsTab.parse(row)).toMatchObject({ kind: 'ok', item: { categoryId: OVERALL_CATEGORY, monthlyLimit: 5000 } });
  });
});

describe('safe to spend today', () => {
  it.each([
    ['first day', 3100, '2026-12-01', 31, 100],
    ['last day', 250, '2026-12-31', 1, 250],
    ['already over budget', -500, '2026-12-15', 17, 0],
    ['nothing left', 0, '2026-12-15', 17, 0],
    ['leap year', 290, '2028-02-01', 29, 10],
    ['rounded down', 100, '2026-12-29', 3, 33.33],
  ])('%s', (_name, remaining, today, days, expected) => {
    expect(daysLeftInMonth(today)).toBe(days);
    expect(safeToSpend(remaining, today)).toBe(expected);
  });
});
