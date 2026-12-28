import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CATEGORIES } from '../constants/defaults';
import { syncWithSheet } from '../services/googleSheetsService';
import { Category, SyncDataset, Transaction } from '../types';
import { computeAccountBalances, sumBalances } from '../utils/accounts';
import { addTag, changeCategory, normalizeTag, restoreDeleted, sharedCategoryType, softDelete } from '../utils/bulkActions';
import { FakeGoogle } from './fakeGoogle';
import { makeAccount, makeDataset, makeTx, NOW } from './helpers';

const LATER = '2026-12-21T10:00:00.000Z';
const category = (id: string, type: Category['type']): Category => ({ id, name: id, icon: 'Tag', color: '#000000', type });
const all = (txs: Transaction[]) => new Set(txs.map((t) => t.id));

describe('bulk category change', () => {
  const expense = makeTx({ id: 'e', rev: 3 });
  const income = makeTx({ id: 'i', type: 'income', categoryId: 'cat_salary' });
  const transfer = makeTx({ id: 't', type: 'transfer', categoryId: '', transferToAccountId: 'cash' });

  it('is offered only for rows of one type, without transfers', () => {
    expect(sharedCategoryType([expense, makeTx()])).toBe('expense');
    expect(sharedCategoryType([income])).toBe('income');
    for (const rows of [[], [transfer], [expense, income], [expense, transfer], [transfer, expense]]) {
      expect(sharedCategoryType(rows)).toBeNull();
    }
  });

  it('changes only rows the category fits, and marks them for sync', () => {
    const rows = [expense, income, transfer, makeTx({ id: 'gone', isDeleted: true }), makeTx({ id: 'same', categoryId: 'food' }), makeTx({ id: 'other' })];
    const ids = new Set(['e', 'i', 't', 'gone', 'same']);
    const next = changeCategory(rows, ids, category('food', 'expense'), LATER);
    expect(next[0]).toEqual({ ...expense, categoryId: 'food', rev: 4, updatedAt: LATER, syncStatus: 'pending' });
    for (const i of [1, 2, 3, 4, 5]) expect(next[i]).toBe(rows[i]);
  });

  it('lets a category for both types take income and expenses, but never transfers', () => {
    const next = changeCategory([expense, income, transfer], new Set(['e', 'i', 't']), category('misc', 'both'), LATER);
    expect(next.map((t) => t.categoryId)).toEqual(['misc', 'misc', '']);
  });
});

describe('bulk tag', () => {
  it('keeps existing tags and never repeats one', () => {
    const rows = [
      makeTx({ id: 'a', tags: ['work', 'food'] }),
      makeTx({ id: 'b', tags: ['Trip'] }),
      makeTx({ id: 'c', tags: undefined }),
      makeTx({ id: 'd', type: 'transfer' }),
      makeTx({ id: 'not-selected' }),
    ];
    const next = addTag(rows, new Set(['a', 'b', 'c', 'd']), '  TRIP ', LATER);
    expect(next.map((t) => t.tags)).toEqual([['work', 'food', 'trip'], ['Trip'], ['trip'], ['trip'], []]);
    expect(next[1]).toBe(rows[1]);
    const again = addTag(next, new Set(['a', 'b', 'c', 'd']), 'trip', LATER);
    again.forEach((t, i) => expect(t).toBe(next[i]));
  });

  it('ignores an empty tag and never contains the Sheet separator', () => {
    const rows = [makeTx()];
    expect(addTag(rows, all(rows), ' ; ', LATER)).toBe(rows);
    expect(normalizeTag('goa;2026  trip')).toBe('goa 2026 trip');
  });
});

describe('bulk delete and undo', () => {
  const accounts = [makeAccount('hdfc', { openingBalance: 1000 }), makeAccount('cash', { type: 'cash' })];
  const rows = [
    makeTx({ id: 'a', amount: 40, tags: ['x'], notes: 'n' }),
    makeTx({ id: 'b', type: 'transfer', transferToAccountId: 'cash', amount: 100 }),
    makeTx({ id: 'c', amount: 5 }),
    makeTx({ id: 'earlier', isDeleted: true, rev: 2 }),
  ];
  const balances = (txs: Transaction[]) => [...computeAccountBalances(accounts, txs)];

  it('restores rows and balances exactly, as a newer version', () => {
    const ids = new Set(['a', 'b']);
    const deleted = softDelete(rows, ids, NOW);
    expect(deleted.map((t) => t.isDeleted)).toEqual([true, true, false, true]);
    expect(sumBalances(computeAccountBalances(accounts, deleted))).toBe(995);
    const restored = restoreDeleted(deleted, ids, LATER);
    expect(balances(restored)).toEqual(balances(rows));
    expect(restored[0]).toEqual({ ...rows[0], rev: 3, updatedAt: LATER, syncStatus: 'pending' });
    expect(restored[2]).toBe(rows[2]);
    expect(restored[3]).toBe(rows[3]); // deleted earlier, so it stays deleted
  });
});

describe('bulk changes and sync', () => {
  let google: FakeGoogle;
  const sync = (data: SyncDataset) => syncWithSheet('token', 'sheet', data, '₹');
  const recent = new Date().toISOString();
  beforeEach(() => {
    google = new FakeGoogle();
    vi.stubGlobal('fetch', google.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends 100 changed rows in as few requests as one', async () => {
    const rows = Array.from({ length: 100 }, (_, i) => makeTx({ id: `r${i}`, updatedAt: recent }));
    const { merged } = await sync(makeDataset({ transactions: rows }));
    const requestsFor = async (change: (txs: Transaction[]) => Transaction[]) => {
      google.writes = 0;
      const result = await sync({ ...merged, transactions: change(merged.transactions) });
      expect(result.warnings).toEqual([]);
      return google.writes;
    };
    const one = await requestsFor((txs) => addTag(txs, new Set(['r0']), 'one', recent));
    const food = DEFAULT_CATEGORIES.find((c) => c.id === 'cat_food')!;
    expect(one).toBeGreaterThan(0);
    expect(await requestsFor((txs) => changeCategory(txs, all(txs), food, recent))).toBe(one);
    expect(google.tabs.get('Transactions')!.slice(1).every((r) => r.includes('cat_food'))).toBe(true);
  });

  it('undoes a deletion that already reached the Sheet and another device, with its receipt', async () => {
    const receiptUrl = 'data:image/png;base64,AAAA';
    const start = makeDataset({ transactions: [makeTx({ id: 'r', receiptUrl, receiptRev: 1, updatedAt: recent })] });
    const ids = new Set(['r']);
    let a = (await sync(start)).merged;
    a = (await sync({ ...a, transactions: softDelete(a.transactions, ids, recent) })).merged;
    // This device first sees the entry while it is deleted
    let b = (await sync(makeDataset())).merged;
    expect(b.transactions[0]).toMatchObject({ isDeleted: true });

    a = (await sync({ ...a, transactions: restoreDeleted(a.transactions, ids, recent) })).merged;
    b = (await sync(b)).merged;
    a = (await sync(a)).merged;
    for (const device of [a, b]) expect(device.transactions[0]).toMatchObject({ isDeleted: false, receiptUrl });
    google.writes = 0;
    await sync(a);
    await sync(b);
    expect(google.writes).toBe(0);
  });
});
