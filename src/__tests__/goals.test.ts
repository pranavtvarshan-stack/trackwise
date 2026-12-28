import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDB } from 'idb';
import { SavingsGoal } from '../types';
import { goalProgress } from '../utils/goals';
import { COLLECTIONS, getDatabase, loadUserDataset, saveCollection } from '../utils/idbStorage';
import { createBackup, restoreBackup } from '../utils/backup';
import { DEFAULT_USER_SETTINGS } from '../utils/storage';
import { syncWithSheet } from '../services/googleSheetsService';
import { FakeGoogle } from './fakeGoogle';
import { makeDataset, makeTx, NOW } from './helpers';

const goal = (o: Partial<SavingsGoal> = {}): SavingsGoal => ({
  id: 'g1', name: 'Trip', targetAmount: 10000, currentAmount: 2500, createdAt: NOW, updatedAt: NOW, rev: 1, isDeleted: false, ...o,
});
const TODAY = '2026-12-20';

describe('goal progress', () => {
  it('suggests a monthly amount only when there is a date ahead', () => {
    expect(goalProgress(goal(), TODAY)).toEqual({ percentage: 25, remaining: 7500, isReached: false, isPastDue: false });
    expect(goalProgress(goal({ targetDate: '2027-03-01' }), TODAY)).toMatchObject({ monthsLeft: 3, monthly: 2500 });
    expect(goalProgress(goal({ targetDate: '2026-12-31' }), TODAY)).toMatchObject({ monthsLeft: 1, monthly: 7500 });
    expect(goalProgress(goal({ targetDate: '2026-12-19' }), TODAY)).toMatchObject({ isPastDue: true });
  });
  it('rounds up so the target is really reached', () => {
    const p = goalProgress(goal({ targetAmount: 100, currentAmount: 0, targetDate: '2027-03-20' }), TODAY);
    expect(p.monthly).toBe(33.34);
    expect(goalProgress(goal({ targetAmount: 0.3, currentAmount: 0, targetDate: '2027-03-20' }), TODAY).monthly).toBe(0.1);
  });
  it('shows 100% only when it is there', () => {
    expect(goalProgress(goal({ currentAmount: 9999 }), TODAY).percentage).toBe(99);
    expect(goalProgress(goal({ currentAmount: 12000, targetDate: '2027-01-01' }), TODAY)).toEqual({ percentage: 100, remaining: 0, isReached: true, isPastDue: false });
  });
});

describe('storing goals', () => {
  let google: FakeGoogle;
  beforeEach(() => {
    google = new FakeGoogle();
    vi.stubGlobal('fetch', google.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('upgrades an older database without losing anything', async () => {
    const old = ['transactions', 'budgets', 'recurring', 'categories', 'paymentMethods', 'accounts'];
    const v2 = await openDB('trackwise_pro_db', 2, {
      upgrade: (db) => old.forEach((n) => void db.createObjectStore(n, { keyPath: ['namespace', 'id'] }).createIndex('by_namespace', 'namespace')),
    });
    await v2.put('transactions', { namespace: 'a@b.c', id: 'keep', data: makeTx({ id: 'keep' }) });
    v2.close();
    const db = await getDatabase();
    expect([...db.objectStoreNames].sort()).toEqual([...COLLECTIONS].sort());
    const data = await loadUserDataset('a@b.c');
    expect(data.transactions.map((t) => t.id)).toEqual(['keep']);
    expect([data.goals, data.rules]).toEqual([[], []]);
    await saveCollection('goals', [goal()], 'a@b.c');
    expect((await loadUserDataset('a@b.c')).goals).toEqual([goal()]);
  });
  it('syncs through its own tab, and adds the tab to an older Sheet', async () => {
    await syncWithSheet('t', 's', makeDataset(), '₹');
    google.tabs.delete('Goals');
    google.tabs.delete('Rules');
    const g = goal({ targetDate: '2027-03-01', linkedAccountId: 'hdfc' });
    const first = await syncWithSheet('t', 's', makeDataset({ goals: [g] }), '₹');
    expect(first.warnings).toEqual([]);
    const other = await syncWithSheet('t', 's', makeDataset(), '₹');
    expect(other.merged.goals[0]).toMatchObject({ name: 'Trip', targetAmount: 10000, currentAmount: 2500, targetDate: '2027-03-01', linkedAccountId: 'hdfc' });
    expect((await syncWithSheet('t', 's', other.merged, '₹')).changed).toBe(false);
  });
  it('is part of backups, and old backups still restore', () => {
    const data = makeDataset({ goals: [goal()], transactions: [makeTx()] });
    const file = createBackup(data, DEFAULT_USER_SETTINGS);
    expect(restoreBackup(file, makeDataset())!.data.goals[0]).toMatchObject({ name: 'Trip', rev: 2 });
    const { goals: _g, rules: _r, ...old } = JSON.parse(file);
    expect(restoreBackup(JSON.stringify(old), data)!.data.goals).toHaveLength(1);
  });
});
