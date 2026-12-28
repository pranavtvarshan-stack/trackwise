import { describe, expect, it } from 'vitest';
import { computeAccountBalances, sumBalances } from '../utils/accounts';
import { balanceTrend, compareWithLastMonth, spendByPayee, spendByTag } from '../utils/insights';
import { makeAccount, makeTx } from './helpers';

const accounts = [makeAccount('hdfc', { openingBalance: 1000 }), makeAccount('icici')];
const txs = [
  makeTx({ date: '2026-10-05', type: 'income', categoryId: 'cat_salary', amount: 500 }),
  makeTx({ date: '2026-12-02', amount: 200, owed: [{ id: 'o', person: 'A', amount: 150 }] }),
  makeTx({ date: '2026-12-03', type: 'transfer', amount: 300, transferToAccountId: 'icici' }),
  makeTx({ date: '2027-01-04', amount: 50 }),
  makeTx({ date: '2026-11-04', amount: 999, isDeleted: true }),
];
const balances = computeAccountBalances(accounts, txs);

describe('balance trend', () => {
  it('ends at the current total and starts at the opening balance', () => {
    const points = balanceTrend(txs, 'all', sumBalances(balances), '2026-12-29');
    expect(points.map((p) => [p.month, p.balance])).toEqual([
      ['2026-09', 1000], ['2026-10', 1500], ['2026-11', 1500], ['2026-12', 1250],
    ]);
    expect(points[0].label).toBe('Sep 26');
  });
  it('counts transfers for one account', () => {
    expect(balanceTrend(txs, 'icici', balances.get('icici')!, '2026-12-29').slice(-2).map((p) => p.balance)).toEqual([0, 300]);
  });
  it('has at most the requested months, and nothing without transactions', () => {
    const old = makeTx({ date: '2020-01-01', amount: 10 });
    expect(balanceTrend([old], 'all', -10, '2026-12-29')).toHaveLength(12);
    expect(balanceTrend([], 'all', 5, '2026-12-29')).toEqual([]);
  });
});

describe('compared with last month', () => {
  const food = (date: string, amount: number, categoryId = 'cat_food') => makeTx({ date, amount, categoryId });
  it('compares the same days', () => {
    const list = [food('2026-12-05', 118), food('2026-11-05', 100), food('2026-11-20', 900), food('2026-12-06', 50, 'cat_new'), food('2026-12-30', 7000)];
    expect(compareWithLastMonth(list, '2026-12-10')).toEqual([
      { categoryId: 'cat_food', amount: 118, previous: 100, percent: 18 },
      { categoryId: 'cat_new', amount: 50, previous: 0, percent: null },
    ]);
  });
  it('compares whole months on the last day, and across a year', () => {
    expect(compareWithLastMonth([food('2027-02-28', 50), food('2027-01-31', 100)], '2027-02-28')[0].percent).toBe(-50);
    expect(compareWithLastMonth([food('2027-01-02', 50), food('2026-12-02', 50)], '2027-01-05')[0].percent).toBe(0);
  });
});

describe('spending by tag and payee', () => {
  const list = [
    makeTx({ title: 'Swiggy', amount: 100, date: '2026-12-01', tags: ['Trip', 'food'] }),
    makeTx({ title: ' SWIGGY ', amount: 50, date: '2026-12-09', tags: ['trip', 'Trip'] }),
    makeTx({ title: 'Uber', amount: 500, owed: [{ id: 'o', person: 'A', amount: 480 }] }),
    makeTx({ title: 'Salary', amount: 9000, type: 'income', tags: ['food'] }),
  ];
  it('merges spellings and uses the own share', () => {
    expect(spendByPayee(list).map((g) => [g.name, g.amount, g.count])).toEqual([['SWIGGY', 150, 2], ['Uber', 20, 1]]);
  });
  it('counts a repeated tag once', () => {
    expect(spendByTag(list).map((g) => [g.key, g.amount, g.count])).toEqual([['trip', 150, 2], ['food', 100, 1]]);
  });
});
