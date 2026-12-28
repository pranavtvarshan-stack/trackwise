import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CASH_ACCOUNT_ID, computeAccountBalances, PRIMARY_BANK_ACCOUNT_ID } from '../utils/accounts';
import { DEFAULT_CATEGORIES } from '../constants/defaults';

const USER = 'someone@example.com';
let storage: typeof import('../utils/idbStorage');

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  storage = await import('../utils/idbStorage');
});

/** Creates the database exactly as version 1 of the app did. */
async function createV1Database(records: { namespace: string; id: string; data: object }[]) {
  const db = await openDB('trackwise_pro_db', 1, {
    upgrade(d) {
      for (const name of ['transactions', 'budgets', 'recurring', 'categories', 'paymentMethods']) {
        d.createObjectStore(name, { keyPath: ['namespace', 'id'] }).createIndex('by_namespace', 'namespace');
      }
    },
  });
  for (const r of records) await db.put('transactions', r);
  db.close();
}

const legacyTx = (id: string, paymentMethod: string, amount: number, type = 'income') => ({
  id, title: id, amount, type, categoryId: 'cat_salary', date: '2026-01-05', paymentMethod,
  createdAt: '2026-01-05T00:00:00.000Z', rev: 3,
});

describe('IndexedDB upgrade', () => {
  it('moves a version 1 database to accounts without losing anything', async () => {
    await createV1Database([
      { namespace: USER, id: 'a', data: legacyTx('a', 'UPI', 900) },
      { namespace: USER, id: 'b', data: legacyTx('b', 'Cash', 75) },
      { namespace: 'other@example.com', id: 'c', data: legacyTx('c', 'UPI', 1) },
    ]);
    const data = await storage.loadUserDataset(USER);
    expect(data.transactions.map((t) => [t.id, t.accountId, t.rev]).sort()).toEqual([
      ['a', PRIMARY_BANK_ACCOUNT_ID, 3],
      ['b', CASH_ACCOUNT_ID, 3],
    ]);
    const balances = computeAccountBalances(data.accounts, data.transactions);
    expect([balances.get(PRIMARY_BANK_ACCOUNT_ID), balances.get(CASH_ACCOUNT_ID)]).toEqual([900, 75]);

    await storage.saveDataset(data, USER);
    const reloaded = await storage.loadUserDataset(USER); // IndexedDB returns records sorted by ID
    for (const name of storage.COLLECTIONS) {
      expect(reloaded[name]).toHaveLength(data[name].length);
      const saved: { id: string }[] = data[name];
      expect(reloaded[name]).toEqual(expect.arrayContaining(saved));
    }
    expect((await storage.loadUserDataset('other@example.com')).transactions).toHaveLength(1);
  });

  it('merges leftover localStorage data instead of replacing IndexedDB', async () => {
    await createV1Database([{ namespace: USER, id: 'a', data: legacyTx('a', 'UPI', 900) }]);
    localStorage.setItem('trackwise_transactions_v1', JSON.stringify([legacyTx('old', 'Cash', 5)]));
    const data = await storage.loadUserDataset(USER);
    expect(data.transactions.map((t) => t.id).sort()).toEqual(['a', 'old']);
    expect(localStorage.getItem('trackwise_transactions_v1')).toBeNull();
  });
});

describe('custom categories', () => {
  it('survive a reload even if defaults were left in localStorage', async () => {
    const data = await storage.loadUserDataset(USER);
    const custom = { id: 'cat_pets', name: 'Pets', icon: 'Heart', color: '#ef4444', type: 'expense' as const };
    await storage.saveDataset({ ...data, categories: [...data.categories, custom] }, USER);
    localStorage.setItem('trackwise_categories_v1', JSON.stringify(DEFAULT_CATEGORIES));
    const reloaded = await storage.loadUserDataset(USER);
    expect(reloaded.categories.some((c) => c.id === 'cat_pets')).toBe(true);
  });
});

describe('sample data and sign-in', () => {
  it('is only given to offline users, once', async () => {
    expect((await storage.loadUserDataset(USER)).transactions).toHaveLength(0);
    expect((await storage.loadUserDataset('guest')).transactions.length).toBeGreaterThan(0);
    expect((await storage.loadUserDataset('guest')).transactions).toHaveLength(0);
  });

  it('moves real offline data into the account on sign-in, without the samples', async () => {
    const guest = await storage.loadUserDataset('guest');
    const real = { ...guest.transactions[0], id: 'mine', title: 'Mine' };
    const edited = { ...guest.transactions[1], rev: 2, title: 'Edited sample' };
    await storage.saveDataset({ ...guest, transactions: [real, edited, ...guest.transactions.slice(2)] }, 'guest');

    expect((await storage.loadUserDataset(USER)).transactions).toHaveLength(0); // not without consent
    localStorage.setItem(storage.ADOPT_GUEST_KEY, 'true');
    const data = await storage.loadUserDataset(USER);
    expect(data.transactions.map((t) => t.title).sort()).toEqual(['Edited sample', 'Mine']);
    expect((await storage.loadUserDataset('guest')).transactions).toHaveLength(0);
  });
});

describe('wiping', () => {
  it('removes every namespace and blocks later saves', async () => {
    const guest = await storage.loadUserDataset('guest');
    await storage.saveDataset(guest, 'guest');
    await storage.saveDataset(guest, USER);
    await storage.wipeDatabase();
    await storage.saveDataset(guest, USER);
    expect((await storage.loadUserDataset(USER)).transactions).toHaveLength(0);
    expect((await storage.loadUserDataset('guest')).transactions).toHaveLength(0);
  });
});

describe('backups', () => {
  it('restores backups from before accounts existed', async () => {
    const { restoreBackup } = await import('../utils/backup');
    const current = await storage.loadUserDataset(USER);
    const file = JSON.stringify({ version: '1.0', transactions: [legacyTx('a', 'Cash', 5), { id: 'bad', date: 'x' }] });
    const restored = restoreBackup(file, current)!.data;
    expect(restored.transactions).toHaveLength(1);
    expect(restored.transactions[0]).toMatchObject({ accountId: CASH_ACCOUNT_ID, rev: 4 });
    expect(restoreBackup('{"hello":1}', current)).toBeNull();
    expect(restoreBackup('not json', current)).toBeNull();
  });
});
