import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bump, computeAccountActivity, computeAccountBalances, computeTotals } from '../utils/accounts';
import { changeCategory } from '../utils/bulkActions';
import {
  categoryShares, inCategory, ownAmount, paybackId, pendingSettlements, resolvePaybacks, spendByCategory, validSplits,
} from '../utils/shares';
import { DEFAULT_CATEGORIES } from '../constants/defaults';
import { mergeTransactions } from '../services/sheets/merge';
import { syncWithSheet } from '../services/googleSheetsService';
import { transactionsTab } from '../services/sheets/schema';
import { FakeGoogle } from './fakeGoogle';
import { makeAccount, makeDataset, makeTx, NOW } from './helpers';

const splits = [{ categoryId: 'cat_food', amount: 700 }, { categoryId: 'cat_groceries', amount: 300 }];
const owed = [{ id: 'o1', person: 'Asha', amount: 250 }, { id: 'o2', person: 'Ravi', amount: 150 }];
const sum = (parts: { amount: number }[]) => Math.round(parts.reduce((s, p) => s + p.amount, 0) * 100) / 100;

describe('splitting across categories', () => {
  it('counts each part under its own category', () => {
    const txs = [makeTx({ amount: 1000, categoryId: 'cat_food', splits }), makeTx({ amount: 50, categoryId: 'cat_groceries' })];
    expect(Object.fromEntries(spendByCategory(txs))).toEqual({ cat_food: 700, cat_groceries: 350 });
    expect(computeTotals(txs).expense).toBe(1050);
    expect(inCategory(txs[0], 'cat_groceries')).toBe(true);
    expect(computeTotals(txs, 'cat_groceries').expense).toBe(350);
  });
  it('leaves ordinary transactions exactly as they were', () => {
    const tx = makeTx({ amount: 99.99 });
    expect(categoryShares(tx)).toEqual([{ categoryId: 'cat_groceries', amount: 99.99 }]);
    expect(ownAmount(tx)).toBe(99.99);
    expect(categoryShares(makeTx({ type: 'transfer', transferToAccountId: 'b' }))).toEqual([]);
  });
  it('ignores a split that does not add up', () => {
    const tx = makeTx({ amount: 1200, categoryId: 'cat_food', splits });
    expect(validSplits(tx)).toBeNull();
    expect(categoryShares(tx)).toEqual([{ categoryId: 'cat_food', amount: 1200 }]);
    expect(validSplits(makeTx({ amount: 0.3, splits: [{ categoryId: 'a', amount: 0.1 }, { categoryId: 'b', amount: 0.2 }] }))).not.toBeNull();
  });
  it('is replaced when the category is changed in bulk', () => {
    const tx = makeTx({ id: 'x', amount: 1000, categoryId: 'cat_food', splits });
    const [changed] = changeCategory([tx], new Set(['x']), DEFAULT_CATEGORIES.find((c) => c.id === 'cat_food')!, NOW);
    expect(changed.splits).toBeUndefined();
    expect(spendByCategory([changed]).get('cat_food')).toBe(1000);
  });
});

describe('money owed by friends', () => {
  const expense = makeTx({ id: 'dinner', amount: 1000, categoryId: 'cat_food', owed });
  const payback = makeTx({ id: 'p', type: 'income', amount: 250, categoryId: 'cat_other_income', settles: 'o1' });
  it('counts only my share as spending, but the full amount in the balance', () => {
    expect(ownAmount(expense)).toBe(600);
    expect(computeTotals([expense]).expense).toBe(600);
    expect(computeAccountActivity([expense]).get('hdfc')?.expense).toBe(600);
    expect(computeAccountBalances([makeAccount('hdfc')], [expense]).get('hdfc')).toBe(-1000);
  });
  it('spreads what is owed over a split without losing a paisa', () => {
    const parts = categoryShares({ ...expense, splits });
    expect(parts).toEqual([{ categoryId: 'cat_food', amount: 420 }, { categoryId: 'cat_groceries', amount: 180 }]);
    for (const amount of [100, 33.33, 0.05]) {
      const three = [amount, amount, amount].map((a, i) => ({ categoryId: `c${i}`, amount: a }));
      const tx = makeTx({ amount: sum(three), splits: three, owed: [{ id: 'x', person: 'A', amount: 0.02 }] });
      expect(sum(categoryShares(tx))).toBe(ownAmount(tx));
      expect(categoryShares(tx).every((p) => p.amount >= 0)).toBe(true);
    }
  });
  it('settles without creating income, and reopens when the payback is deleted', () => {
    const all = [expense, payback];
    expect(computeTotals(all)).toEqual({ income: 0, expense: 600, net: -600 });
    expect(computeAccountBalances([makeAccount('hdfc')], all).get('hdfc')).toBe(-750);
    expect(pendingSettlements(all).map((s) => [s.share.person, s.remaining])).toEqual([['Ravi', 150]]);
    expect(pendingSettlements([expense, { ...payback, isDeleted: true }])).toHaveLength(2);
  });
  it('keeps track of part payments', () => {
    expect(pendingSettlements([expense, { ...payback, amount: 100 }]).find((s) => s.share.id === 'o1')).toMatchObject({ paid: 100, remaining: 150 });
  });
  it('treats a payback as income once its expense is gone', () => {
    expect(computeTotals(resolvePaybacks([payback])).income).toBe(250);
    expect(resolvePaybacks([expense, payback])[1].settles).toBe('o1');
  });
  it('gives the same payback the same ID on two devices', () => {
    const id = paybackId('o1', [expense]);
    expect(paybackId('o1', [expense])).toBe(id);
    expect(paybackId('o1', [expense, { ...payback, isDeleted: true }])).not.toBe(id);
  });
  it('never makes spending negative', () => {
    expect(ownAmount({ ...expense, amount: 300 })).toBe(0);
  });
});

describe('syncing splits', () => {
  let google: FakeGoogle;
  beforeEach(() => {
    google = new FakeGoogle();
    vi.stubGlobal('fetch', google.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());
  const accounts = [makeAccount('hdfc', { isDefault: true })];

  it('reaches another device, and leaves plain transactions without a Details row', async () => {
    const data = makeDataset({ accounts, transactions: [makeTx({ id: 'a', amount: 1000, splits, owed }), makeTx({ id: 'b' })] });
    await syncWithSheet('t', 's', data, '₹');
    expect(google.tabs.get('Transactions')![0]).toEqual(transactionsTab.headers);
    expect(google.tabs.get('Details')).toHaveLength(2);
    const other = await syncWithSheet('t', 's', makeDataset({ accounts }), '₹');
    expect(other.merged.transactions.find((t) => t.id === 'a')).toMatchObject({ splits, owed });
    expect((await syncWithSheet('t', 's', other.merged, '₹')).changed).toBe(false);
  });
  it('keeps a split when an older version edits the title', () => {
    const mine = makeTx({ id: 'a', amount: 1000, splits, extraRev: 1 });
    const theirs = makeTx({ id: 'a', amount: 1000, title: 'New title', rev: 3 });
    expect(mergeTransactions([mine], [theirs])[0]).toMatchObject({ title: 'New title', splits });
  });
  it('keeps the newest split when both sides changed different things', () => {
    const base = makeTx({ id: 'a', amount: 1000, splits, extraRev: 1 });
    const cleared = bump(base, { splits: undefined }, NOW);
    const renamed = bump(bump(base, { title: 'X' }, NOW), { title: 'Y' }, NOW);
    const merged = mergeTransactions([renamed], [cleared])[0];
    expect([merged.title, merged.splits]).toEqual(['Y', undefined]);
    expect(mergeTransactions([cleared], [renamed])[0].splits).toBeUndefined();
  });
});
