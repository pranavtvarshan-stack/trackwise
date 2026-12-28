import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { syncWithSheet } from '../services/googleSheetsService';
import { mergeDatasets, mergeEntityCollections, mergeTransactions } from '../services/sheets/merge';
import {
  accountsTab,
  categoriesTab,
  Cell,
  computeSyncFingerprint,
  parseTab,
  receiptRowFor,
  SheetStructureError,
  transactionsTab,
} from '../services/sheets/schema';
import { CASH_ACCOUNT_ID, PRIMARY_BANK_ACCOUNT_ID } from '../utils/accounts';
import { SyncDataset, Transaction } from '../types';
import { FakeGoogle } from './fakeGoogle';
import { makeAccount, makeDataset, makeTx } from './helpers';

const ctx = { nowIso: '2026-12-20T00:00:00.000Z', currencySymbol: '₹', balances: new Map<string, number>() };
/** What the Sheets API returns for a value that was written with USER_ENTERED. */
const stored = (row: Cell[]): Cell[] =>
  row.map((c) => (typeof c === 'string' && c.startsWith("'") ? c.slice(1) : c === 'TRUE' ? true : c === 'FALSE' ? false : c));

const OLD_TX_HEADERS = transactionsTab.headers.slice(0, 12);
const oldRow = (id: string, over: Record<number, Cell> = {}): Cell[] => {
  const row: Cell[] = [id, '2026-01-05', 'Tea', 'expense', 'cat_food', 20, 'UPI', '', '', '2026-01-05T00:00:00.000Z', false, 1];
  for (const [i, v] of Object.entries(over)) row[+i] = v;
  return row;
};

describe('transaction rows', () => {
  it('round-trip, including transfers and awkward text', () => {
    const txs = [
      makeTx({ title: '=IMPORTXML("http://x")', notes: "it's 1/2", tags: ['a', 'b'], importKey: '2026-12-05|100.00|x|' }),
      makeTx({ type: 'transfer', categoryId: '', accountId: 'hdfc', transferToAccountId: 'cash', amount: 0.1 }),
      makeTx({ paymentMethod: 'pm_123', isDeleted: true, rev: 7 }),
    ];
    const rows = txs.map((t) => transactionsTab.serialize(t, ctx));
    expect(rows[0][2]).toBe(`'=IMPORTXML("http://x")`); // stored as text, never as a formula
    const parsed = parseTab(transactionsTab, [transactionsTab.headers, ...rows.map(stored)]);
    expect(parsed.issues).toEqual([]);
    expect(parsed.rewriteIds.size).toBe(0);
    expect(parsed.items.map(transactionsTab.canonical)).toEqual(txs.map(transactionsTab.canonical));
  });

  it('reads Sheets from before accounts and marks them for upgrade', () => {
    const parsed = parseTab(transactionsTab, [OLD_TX_HEADERS, oldRow('a'), oldRow('b', { 6: 'Cash' }), [...oldRow('c').slice(0, 11)]]);
    expect(parsed.headerNeedsWrite).toBe(true);
    expect(parsed.items.map((t) => [t.accountId, t.rev])).toEqual([
      [PRIMARY_BANK_ACCOUNT_ID, 1], [CASH_ACCOUNT_ID, 1], [PRIMARY_BANK_ACCOUNT_ID, 1],
    ]);
    expect([...parsed.rewriteIds]).toEqual(['a', 'b', 'c']);
  });

  it('ignores new columns left behind on the wrong row by an older app version', () => {
    const row = [...oldRow('a'), 'hdfc', '', '', 'some-other-id'];
    expect(parseTab(transactionsTab, [transactionsTab.headers, row]).items[0].accountId).toBe(PRIMARY_BANK_ACCOUNT_ID);
  });

  it('reports unreadable rows instead of inventing values', () => {
    const parsed = parseTab(transactionsTab, [
      OLD_TX_HEADERS,
      oldRow('ok', { 5: '₹1,234.50' }),
      oldRow('amount', { 5: 'lots' }),
      oldRow('date', { 1: 'last week' }),
      oldRow('type', { 3: 'spend' }),
      oldRow('', { 2: 'typed by hand' }),
      [],
      oldRow('ok'),
      oldRow('transfer', { 3: 'transfer' }),
    ]);
    expect(parsed.items.map((t) => [t.id, t.amount])).toEqual([['ok', 1234.5]]);
    expect(parsed.issues.map((i) => i.row)).toEqual([3, 4, 5, 6, 8, 9]);
  });
});

describe('changed headers', () => {
  const swap = (i: number, name: string) => transactionsTab.headers.map((h, j) => (i === j ? name : h));

  it.each([
    ['renamed', swap(5, 'Cost')],
    ['blank in the middle', swap(2, '')],
    ['shifted by an inserted column', ['Mine', ...transactionsTab.headers]],
    ['missing completely', []],
  ])('stops when a header is %s', (_name, header) => {
    expect(() => parseTab(transactionsTab, [header, oldRow('a')])).toThrow(SheetStructureError);
  });

  it('accepts different case and spacing, and an empty tab', () => {
    expect(parseTab(transactionsTab, [swap(0, ' id '), oldRow('a')]).items).toHaveLength(1);
    expect(parseTab(transactionsTab, []).headerNeedsWrite).toBe(true);
  });
});

describe('categories and accounts', () => {
  it('round-trips a custom category and tolerates missing cells', () => {
    const custom = { id: 'cat_pets', name: '=Pets', icon: 'Heart', color: '#ef4444', type: 'both' as const, rev: 2, updatedAt: ctx.nowIso };
    const parsed = parseTab(categoriesTab, [
      categoriesTab.headers, stored(categoriesTab.serialize(custom, ctx)), ['cat_x', 'Short', 'income'], ['cat_y', '', 'income'],
    ]);
    expect(parsed.items[0]).toMatchObject({ name: '=Pets', type: 'both', color: '#ef4444', rev: 2 });
    expect(parsed.items[1]).toMatchObject({ icon: 'Tag', color: '#64748b', isDeleted: false, rev: 1 });
    expect(parsed.issues).toHaveLength(1);
  });

  it('skips the balance summary that older versions kept in Accounts', () => {
    const parsed = parseTab(accountsTab, [accountsTab.headers.slice(0, 4), ['UPI / Online Wallet', 500, '₹', 'x']]);
    expect(parsed).toMatchObject({ items: [], issues: [], headerNeedsWrite: true });
  });
});

describe('merging', () => {
  it('prefers the higher revision, then the later time, then the local copy', () => {
    const pick = (l: Partial<Transaction>, r: Partial<Transaction>) =>
      mergeEntityCollections([makeTx({ id: 'a', title: 'local', ...l })], [makeTx({ id: 'a', title: 'remote', ...r })])[0].title;
    expect(pick({ rev: 2 }, { rev: 1, updatedAt: '2027-01-01T00:00:00.000Z' })).toBe('local');
    expect(pick({}, { updatedAt: '2027-01-01T00:00:00.000Z' })).toBe('remote');
    expect(pick({}, {})).toBe('local');
  });

  it('keeps a local receipt when another device edits the transaction', () => {
    const local = makeTx({ id: 'a', receiptUrl: 'data:image/png;base64,AAAA', receiptRev: 1 });
    const remote = makeTx({ id: 'a', title: 'Edited', rev: 2, receiptRev: 1 });
    expect(mergeTransactions([local], [remote])[0]).toMatchObject({ title: 'Edited', receiptUrl: local.receiptUrl });
  });

  it('does not bring back a deleted built-in category on a new device', () => {
    const old = '2024-01-01T00:00:00.000Z';
    const a = makeDataset();
    a.categories = a.categories.map((c) => (c.id === 'cat_food' ? { ...c, isDeleted: true, rev: 2, updatedAt: old } : c));
    expect(mergeDatasets(makeDataset(), a).categories.find((c) => c.id === 'cat_food')?.isDeleted).toBe(true);
  });
});

describe('full sync', () => {
  let google: FakeGoogle;
  const sync = (data: SyncDataset) => syncWithSheet('token', 'sheet', data, '₹');
  const recent = new Date().toISOString();

  beforeEach(() => {
    google = new FakeGoogle();
    vi.stubGlobal('fetch', google.fetch);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const bigReceipt = `data:image/png;base64,${Buffer.from(new Uint8Array(60_000).fill(7)).toString('base64')}`;
  const deviceA = () =>
    makeDataset({
      accounts: [makeAccount('hdfc', { openingBalance: 100, isDefault: true, rev: 2 }), makeAccount('card', { type: 'credit_card' })],
      transactions: [
        makeTx({ id: 'income', type: 'income', amount: 500, updatedAt: recent }),
        makeTx({ id: 'move', type: 'transfer', categoryId: '', transferToAccountId: 'card', amount: 50, updatedAt: recent }),
        makeTx({ id: 'small', receiptUrl: 'data:image/png;base64,AAAA', receiptRev: 1, updatedAt: recent }),
        makeTx({ id: 'big', receiptUrl: bigReceipt, receiptRev: 1, paymentMethod: 'pm_card', updatedAt: recent }),
      ],
      categories: [{ id: 'cat_pets', name: 'Pets', icon: 'Heart', color: '#ef4444', type: 'expense', rev: 1 }],
      paymentMethods: [{ id: 'pm_card', label: 'HDFC Card', icon: 'CreditCard', rev: 1 }],
    });

  it('carries everything to a new device, and is then quiet', async () => {
    const a = await sync(deviceA());
    expect(a.warnings).toEqual([]);
    const b = await sync(makeDataset());
    expect(b.changed).toBe(true);
    for (const id of ['hdfc', 'card']) expect(b.merged.accounts.some((x) => x.id === id)).toBe(true);
    expect(b.merged.categories.some((c) => c.name === 'Pets')).toBe(true);
    expect(b.merged.paymentMethods.some((p) => p.label === 'HDFC Card')).toBe(true);
    const tx = new Map(b.merged.transactions.map((t) => [t.id, t]));
    expect(tx.get('move')).toMatchObject({ type: 'transfer', accountId: 'hdfc', transferToAccountId: 'card' });
    expect(tx.get('small')?.receiptUrl).toBe('data:image/png;base64,AAAA');
    expect(tx.get('big')?.receiptUrl).toBe(bigReceipt); // via Drive
    expect(google.files.size).toBe(1);

    const a2 = await sync(a.merged); // picks up B's default accounts
    google.writes = 0;
    expect((await sync(a2.merged)).changed).toBe(false);
    expect((await sync(b.merged)).changed).toBe(false);
    expect(google.writes).toBe(0);
  });

  it('warns, and still syncs the rest, when a large receipt cannot be uploaded', async () => {
    google.failUploads = true;
    const { warnings, merged } = await sync(deviceA());
    expect(warnings.join()).toContain('receipt photo');
    expect(merged.transactions.find((t) => t.id === 'big')?.receiptUrl).toBe(bigReceipt);
    expect(receiptRowFor(merged.transactions.find((t) => t.id === 'big')!)).toMatchObject({ storage: 'local-only', ref: '' });
    google.failUploads = false; // retried on the next sync
    expect((await sync(merged)).warnings).toEqual([]);
    expect(google.files.size).toBe(1);
  });

  it('upgrades a Sheet made by the previous version in place', async () => {
    google.tabs = new Map<string, Cell[][]>([
      ['Transactions', [OLD_TX_HEADERS, oldRow('a', { 3: 'income', 5: 900 }), oldRow('b', { 6: 'Cash' })]],
      ['Budgets', [['ID', 'Category ID', 'Monthly Limit', 'Alert Threshold', 'Updated At', 'Is Deleted', 'Rev']]],
      ['Accounts', [accountsTab.headers.slice(0, 4), ['UPI / Online Wallet', 900, '₹', 'x'], ['Liquid Cash Wallet', -20, '₹', 'x'], ['Total Net Balance', 880, '₹', 'x']]],
    ]);
    const { warnings, merged } = await sync(makeDataset());
    expect(warnings).toEqual([]);
    expect(merged.transactions.map((t) => t.accountId)).toEqual([PRIMARY_BANK_ACCOUNT_ID, CASH_ACCOUNT_ID]);
    const ledger = google.tabs.get('Transactions')!;
    expect(ledger[0]).toEqual(transactionsTab.headers);
    expect(ledger).toHaveLength(3); // updated, not duplicated
    expect(ledger[2][12]).toBe(CASH_ACCOUNT_ID);
    const accounts = google.tabs.get('Accounts')!.slice(1).filter((r) => r.some((c) => c !== ''));
    expect(accounts.map((r) => [r[0], r[1]])).toEqual([['UPI / Primary Bank', 900], ['Cash', -20]]);
  });

  it('changes nothing anywhere when headers were edited', async () => {
    const { merged } = await sync(deviceA());
    google.tabs.get('Transactions')![0][5] = 'Cost';
    const before = JSON.stringify([...google.tabs]);
    const fingerprint = computeSyncFingerprint(merged);
    await expect(sync(merged)).rejects.toThrow(/Column F in the "Transactions" tab should be named "Amount"/);
    expect(JSON.stringify([...google.tabs])).toBe(before);
    expect(computeSyncFingerprint(merged)).toBe(fingerprint);
  });

  it('keeps local data and repairs the Sheet when a cell is corrupted', async () => {
    const { merged } = await sync(deviceA());
    google.tabs.get('Transactions')![1][5] = '#REF!';
    const result = await sync(merged);
    expect(result.warnings.join()).toMatch(/1 row in the "Transactions" tab could not be read/);
    expect(result.merged.transactions.find((t) => t.id === 'income')?.amount).toBe(500);
    expect(google.tabs.get('Transactions')![1][5]).toBe(500);
    expect((await sync(result.merged)).warnings).toEqual([]);
  });

  it('rebuilds a deleted tab from this device and says so', async () => {
    const { merged } = await sync(deviceA());
    google.tabs.delete('Transactions');
    const result = await sync(merged);
    expect(result.merged.transactions).toHaveLength(4);
    expect(google.tabs.get('Transactions')).toHaveLength(5);
    expect(result.warnings.join()).toContain('was rebuilt from this device');
  });

  it('purges old deletions, but never while an unreadable row could be lost', async () => {
    const data = makeDataset({
      transactions: [makeTx({ id: 'keep', updatedAt: recent }), makeTx({ id: 'old', isDeleted: true, rev: 2, updatedAt: '2025-01-01T00:00:00.000Z' })],
    });
    google.tabs.set('Transactions', [
      transactionsTab.headers,
      stored(transactionsTab.serialize({ ...data.transactions[1], isDeleted: false, rev: 1 }, ctx)),
      oldRow('manual', { 5: 'oops' }),
    ]);
    const ids = () => google.tabs.get('Transactions')!.slice(1).map((r) => r[0]).filter(Boolean);
    const first = await sync(data);
    expect(ids()).toEqual(['old', 'manual', 'keep']);
    expect(google.tabs.get('Transactions')![1][10]).toBe(true); // the deletion still reached the Sheet

    google.tabs.get('Transactions')![2][5] = 12; // the user fixes it
    const second = await sync(first.merged);
    expect(second.warnings).toEqual([]);
    expect(ids().sort()).toEqual(['keep', 'manual']);
  });

  it('reports a failed write instead of claiming success', async () => {
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
      url.includes(':append') ? new Response('quota', { status: 429 }) : google.fetch(url, init)
    );
    await expect(sync(deviceA())).rejects.toThrow(/busy/);
  });
});
