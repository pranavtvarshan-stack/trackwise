import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Tag } from 'lucide-react';
import { CATEGORY_ICON_NAMES, getIcon, PAYMENT_METHOD_ICON_NAMES } from '../components/common/iconRegistry';
import { DEFAULT_CATEGORIES, DEFAULT_PAYMENT_METHODS } from '../constants/defaults';
import {
  ACCOUNT_TYPE_ICONS,
  accountForMethod,
  alignPaymentMethod,
  computeAccountBalances,
  deleteAccountAndReassign,
  methodFitsAccount,
  moveTransactions,
  resetOpeningBalances,
  sumBalances,
} from '../utils/accounts';
import { makeAccount, makeDataset, makeTx, NOW } from './helpers';

describe('payment method and account pairs', () => {
  const card = makeAccount('card', { type: 'credit_card' });
  const bank = makeAccount('bank');
  const cash = makeAccount('cash', { type: 'cash' });
  const petty = makeAccount('petty', { type: 'cash', isDefault: true });

  it('allows cash only with cash accounts, and everything else only with the rest', () => {
    expect(methodFitsAccount('Cash', 'cash')).toBe(true);
    expect(methodFitsAccount('cash', 'cash')).toBe(true);
    expect(methodFitsAccount('Cash', 'bank')).toBe(false);
    expect(methodFitsAccount('UPI', 'cash')).toBe(false);
    for (const type of ['bank', 'wallet', 'credit_card'] as const) {
      expect(methodFitsAccount('UPI', type)).toBe(true);
      expect(methodFitsAccount('pm_custom', type)).toBe(true);
    }
  });

  it('switches to the default or first cash account', () => {
    expect(accountForMethod([bank, cash], 'Cash', 'bank')).toBe('cash');
    expect(accountForMethod([bank, cash, petty], 'Cash', 'bank')).toBe('petty');
  });

  it('leaves cash for the default account, or the first bank account', () => {
    expect(accountForMethod([card, bank, cash], 'UPI', 'cash')).toBe('bank');
    expect(accountForMethod([{ ...card, isDefault: true }, bank, cash], 'UPI', 'cash')).toBe('card');
    expect(accountForMethod([card, cash], 'UPI', 'cash')).toBe('card');
  });

  it('keeps an account that already fits, even an archived one', () => {
    expect(accountForMethod([bank, card], 'pm_custom', 'card')).toBe('card');
    expect(accountForMethod([bank, { ...card, isArchived: true }], 'UPI', 'card')).toBe('card');
  });

  it('returns nothing when no account fits', () => {
    expect(accountForMethod([cash], 'UPI', 'cash')).toBe('');
    expect(accountForMethod([cash, { ...bank, isArchived: true }], 'UPI', 'cash')).toBe('');
  });

  it('corrects only methods that do not fit', () => {
    expect(alignPaymentMethod('credit_card', 'bank')).toBe('credit_card');
    expect(alignPaymentMethod('Cash', 'bank')).toBe('UPI');
    expect(alignPaymentMethod('credit_card', 'cash')).toBe('Cash');
  });

  it('keeps pairs valid when an account is deleted', () => {
    const data = { accounts: [bank, cash], transactions: [makeTx({ accountId: 'cash', paymentMethod: 'Cash' })], recurring: [] };
    expect(deleteAccountAndReassign(data, 'cash', 'bank', NOW).transactions[0]).toMatchObject({
      accountId: 'bank',
      paymentMethod: 'UPI',
    });
  });
});

describe('moving transactions', () => {
  const accounts = [makeAccount('bank'), makeAccount('card', { type: 'credit_card' }), makeAccount('cash', { type: 'cash' })];
  const transactions = [
    makeTx({ id: 'a', accountId: 'bank', paymentMethod: 'credit_card', amount: 40, rev: 3 }),
    makeTx({ id: 'b', accountId: 'bank', amount: 60 }),
    makeTx({ id: 'c', accountId: 'card' }),
    makeTx({ id: 'd', type: 'transfer', accountId: 'bank', transferToAccountId: 'cash' }),
    makeTx({ id: 'e', accountId: 'bank', isDeleted: true }),
  ];
  const all = new Set(['a', 'c', 'd', 'e']);

  it('moves only what was selected and marks it for sync', () => {
    const next = moveTransactions(transactions, all, accounts[1], NOW);
    expect(next[0]).toMatchObject({ accountId: 'card', paymentMethod: 'credit_card', rev: 4, syncStatus: 'pending' });
    // not selected, already there, a transfer, deleted
    for (const i of [1, 2, 3, 4]) expect(next[i]).toBe(transactions[i]);
  });

  it('keeps the combined total', () => {
    const total = (txs: typeof transactions) => sumBalances(computeAccountBalances(accounts, txs));
    expect(total(moveTransactions(transactions, all, accounts[1], NOW))).toBe(total(transactions));
  });

  it('changes the payment method when moving to cash', () => {
    expect(moveTransactions(transactions, all, accounts[2], NOW)[0].paymentMethod).toBe('Cash');
  });

  it('refuses an archived target', () => {
    expect(moveTransactions(transactions, all, { ...accounts[1], isArchived: true }, NOW)).toBe(transactions);
  });
});

describe('wiping data', () => {
  it('leaves every account at 0, including archived ones and cards with money owed', () => {
    const accounts = [
      makeAccount('bank', { openingBalance: 5000 }),
      makeAccount('card', { type: 'credit_card', openingBalance: -300, isArchived: true }),
      makeAccount('empty'),
    ];
    const next = resetOpeningBalances(accounts, NOW);
    expect([...computeAccountBalances(next, []).values()]).toEqual([0, 0, 0]);
    expect(next[0]).toMatchObject({ rev: 2, syncStatus: 'pending' }); // so the reset wins in Google Sheets
    expect(next[2]).toBe(accounts[2]);
  });
});

describe('icons', () => {
  it('includes every icon that saved data or Settings can name', () => {
    const names = [
      ...DEFAULT_CATEGORIES.map((c) => c.icon),
      ...DEFAULT_PAYMENT_METHODS.map((p) => p.icon),
      ...Object.values(ACCOUNT_TYPE_ICONS),
      ...CATEGORY_ICON_NAMES,
      ...PAYMENT_METHOD_ICON_NAMES,
      'ArrowLeftRight',
    ];
    expect(names.filter((name) => name !== 'Tag' && getIcon(name) === Tag)).toEqual([]);
  });

  it('falls back for unknown names', () => {
    expect(getIcon('constructor')).toBe(Tag);
  });
});

describe('crash recovery', () => {
  let storage: typeof import('../utils/idbStorage');
  let backup: typeof import('../utils/backup');
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
    storage = await import('../utils/idbStorage');
    backup = await import('../utils/backup');
  });

  it('backs up every user, including damaged records and unmigrated data', async () => {
    const broken = { ...makeAccount('broken'), name: null as unknown as string };
    await storage.saveDataset(makeDataset({ transactions: [makeTx({ id: 'mine' })], accounts: [makeAccount('hdfc'), broken] }), 'me@example.com');
    await storage.saveDataset(makeDataset({ transactions: [makeTx({ id: 'guest' })] }), 'guest');
    localStorage.setItem('trackwise_auth_user', JSON.stringify({ email: 'me@example.com' }));
    localStorage.setItem('trackwise_transactions_v1', JSON.stringify([{ ...makeTx({ id: 'old' }), accountId: undefined }]));

    const backups = await backup.createEmergencyBackups();
    expect(backups.map((b) => [b.owner, b.transactions]).sort()).toEqual([['me@example.com', 2], ['offline', 1]]);

    const mine = backups.find((b) => b.owner === 'me@example.com')!;
    const restored = backup.restoreBackup(mine.json, makeDataset())!.data;
    expect(restored.transactions.map((t) => t.id).sort()).toEqual(['mine', 'old']);
    expect(restored.accounts.some((a) => a.id === 'hdfc')).toBe(true);
    expect(restored.accounts.some((a) => a.id === 'broken')).toBe(false); // the record that crashed the app
  });

  it('erases every user and stops this tab from saving again', async () => {
    await storage.saveDataset(makeDataset({ transactions: [makeTx()] }), 'guest');
    await storage.eraseDatabase();
    await storage.saveDataset(makeDataset({ transactions: [makeTx()] }), 'guest');
    expect((await storage.loadRawDatasets('guest')).size).toBe(0);
  });
});
