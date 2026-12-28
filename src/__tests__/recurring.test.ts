import { describe, expect, it } from 'vitest';
import { RecurringTransaction } from '../types';
import { computeAccountBalances, computeTotals, deleteAccountAndReassign } from '../utils/accounts';
import {
  billDayOf, canLog, currentSkip, dueAfter, dueDates, isRestarting, logCycles, monthlyAmount, resumeChanges, skipChanges, undoSkipChanges,
} from '../utils/recurring';
import { createBackup, restoreBackup } from '../utils/backup';
import { DEFAULT_USER_SETTINGS } from '../utils/storage';
import { mergeDatasets } from '../services/sheets/merge';
import { syncWithSheet } from '../services/googleSheetsService';
import { detailsTab, recurringTab } from '../services/sheets/schema';
import { FakeGoogle } from './fakeGoogle';
import { makeAccount, makeDataset, NOW } from './helpers';
import { afterEach, beforeEach, vi } from 'vitest';

const TODAY = '2026-12-20';
let n = 0;
const id = () => `new${++n}`;
const rec = (o: Partial<RecurringTransaction> = {}): RecurringTransaction => ({
  id: 'r1', title: 'Rent', amount: 100, type: 'expense', categoryId: 'cat_housing', accountId: 'hdfc', paymentMethod: 'UPI',
  frequency: 'monthly', nextDueDate: '2026-12-01', startDate: '2026-01-01', active: true, updatedAt: NOW, rev: 1, isDeleted: false, ...o,
});
const sip = (o: Partial<RecurringTransaction> = {}) =>
  rec({ id: 'sip', title: 'SIP', type: 'transfer', categoryId: '', transferToAccountId: 'mf', amount: 500, ...o });

describe('due dates', () => {
  it('counts every missed cycle and none for paused or future items', () => {
    expect(dueDates(rec({ nextDueDate: '2026-09-15' }), TODAY)).toEqual(['2026-09-15', '2026-10-15', '2026-11-15', '2026-12-15']);
    expect(dueDates(rec({ nextDueDate: TODAY }), TODAY)).toEqual([TODAY]);
    expect(dueDates(rec({ nextDueDate: '2026-12-21' }), TODAY)).toEqual([]);
    expect(dueDates(rec({ active: false }), TODAY)).toEqual([]);
    expect(dueDates(rec({ frequency: 'weekly', nextDueDate: '2026-12-06' }), TODAY)).toHaveLength(3);
    expect(dueDates(rec({ frequency: 'daily', nextDueDate: '1990-01-01' }), TODAY).length).toBe(1000);
  });
  it('does not drift at the end of a month while catching up', () => {
    expect(dueDates(rec({ nextDueDate: '2026-01-31' }), '2026-04-01')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(dueAfter(rec({ nextDueDate: '2024-02-29', frequency: 'yearly' }), 1)).toBe('2025-02-28');
  });
  it('does not drift when paid one month at a time', () => {
    let item = rec({ nextDueDate: '2027-01-31' });
    const dates: string[] = [];
    for (let i = 0; i < 5; i++) {
      item = logCycles(item, 'one', '2027-12-31', NOW, id).item;
      dates.push(item.nextDueDate);
    }
    expect(dates).toEqual(['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30']);
    expect(item.billDay).toBe(31);
    item = logCycles(item, 'one', '2027-12-31', NOW, id).item;
    expect(item).toMatchObject({ nextDueDate: '2027-07-31' });
    expect(item.billDay).toBeUndefined();
  });
  it('keeps the 29th, the 30th and a leap day', () => {
    const next = (o: Partial<RecurringTransaction>) => {
      const once = logCycles(rec(o), 'one', '2030-01-01', NOW, id).item;
      return [once.nextDueDate, dueAfter(once, 1)];
    };
    expect(next({ nextDueDate: '2027-01-29' })).toEqual(['2027-02-28', '2027-03-29']);
    expect(next({ nextDueDate: '2027-01-30' })).toEqual(['2027-02-28', '2027-03-30']);
    expect(next({ nextDueDate: '2027-02-28' })).toEqual(['2027-03-28', '2027-04-28']);
    const leap = rec({ nextDueDate: '2027-02-28', frequency: 'yearly', billDay: 29 });
    expect(dueAfter(leap, 1)).toBe('2028-02-29');
  });
  it('forgets the old day when the date was changed in the Sheet or by an older version', () => {
    expect(billDayOf(rec({ nextDueDate: '2027-03-15', billDay: 31 }))).toBe(15);
    expect(billDayOf(rec({ nextDueDate: '2027-02-28', billDay: 31 }))).toBe(31);
    expect(billDayOf(rec({ nextDueDate: '2027-02-28', billDay: 31, frequency: 'weekly' }))).toBe(28);
  });
  it('keeps the day through skipping, undoing and resuming', () => {
    const feb = rec({ nextDueDate: '2027-02-28', billDay: 31 });
    const once = { ...feb, ...skipChanges(feb, 1) };
    expect(once.nextDueDate).toBe('2027-03-31');
    const twice = { ...once, ...skipChanges(once, 1) };
    expect(twice).toMatchObject({ nextDueDate: '2027-04-30', billDay: 31, skip: { from: '2027-02-28', cycles: 2 } });
    expect(undoSkipChanges(twice)).toEqual({ nextDueDate: '2027-02-28', billDay: 31, skip: undefined });
    const plain = rec({ nextDueDate: '2027-02-28' });
    expect(undoSkipChanges({ ...plain, ...skipChanges(plain, 1) })).toEqual({ nextDueDate: '2027-02-28', billDay: undefined, skip: undefined });
    expect(resumeChanges({ ...feb, active: false }, '2027-04-10')).toMatchObject({ nextDueDate: '2027-04-30', billDay: 31 });
  });
  it('gives a monthly average', () => {
    expect(monthlyAmount(rec({ frequency: 'yearly', amount: 1200 }))).toBe(100);
  });
});

describe('logging', () => {
  it('logs one cycle and moves on by one', () => {
    const r = logCycles(rec({ nextDueDate: '2026-10-05' }), 'one', TODAY, NOW, id);
    expect(r.transactions.map((t) => t.date)).toEqual(['2026-10-05']);
    expect(r.item).toMatchObject({ nextDueDate: '2026-11-05', rev: 2 });
  });
  it('catches up every overdue cycle on its own date', () => {
    const r = logCycles(rec({ nextDueDate: '2026-10-05' }), 'all', TODAY, NOW, id);
    expect(r.transactions.map((t) => t.date)).toEqual(['2026-10-05', '2026-11-05', '2026-12-05']);
    expect(new Set(r.transactions.map((t) => t.id)).size).toBe(3);
    expect(r.item.nextDueDate).toBe('2027-01-05');
  });
  it('dates an early payment today', () => {
    const r = logCycles(rec({ nextDueDate: '2026-12-28' }), 'all', TODAY, NOW, id);
    expect(r.transactions.map((t) => t.date)).toEqual([TODAY]);
    expect(r.item.nextDueDate).toBe('2027-01-28');
  });
  it('skips without logging', () => {
    expect(skipChanges(rec(), 1)).toEqual({ nextDueDate: '2027-01-01', skip: { from: '2026-12-01', to: '2027-01-01', cycles: 1 } });
  });
  it('adds a second skip to the first, counted from the original date', () => {
    const once = { ...rec({ nextDueDate: '2027-01-31' }), ...skipChanges(rec({ nextDueDate: '2027-01-31' }), 1) };
    expect(once.nextDueDate).toBe('2027-02-28');
    expect(skipChanges(once, 1)).toEqual({ nextDueDate: '2027-03-31', skip: { from: '2027-01-31', to: '2027-03-31', cycles: 2 } });
  });
  it('forgets the skip once the bill is logged or its date is edited', () => {
    const skipped = { ...rec(), ...skipChanges(rec(), 1) };
    expect(currentSkip(skipped)?.cycles).toBe(1);
    expect(currentSkip({ ...skipped, nextDueDate: '2027-01-05' })).toBeNull();
    expect(logCycles(skipped, 'one', '2027-01-01', NOW, id).item.skip).toBeUndefined();
  });
  it('reminds from 3 days before a skipped bill returns', () => {
    const skipped = { ...rec(), ...skipChanges(rec(), 1) };
    expect(['2026-12-28', '2026-12-29', '2027-01-01', '2027-01-02'].map((d) => isRestarting(skipped, d))).toEqual([false, true, true, false]);
    expect(isRestarting({ ...skipped, active: false }, '2026-12-30')).toBe(false);
    expect(isRestarting(rec({ nextDueDate: '2027-01-01' }), '2026-12-30')).toBe(false);
  });
  it('resumes from the next due date, without the paused months', () => {
    expect(resumeChanges(rec({ active: false, nextDueDate: '2026-08-31' }), TODAY)).toEqual({ active: true, nextDueDate: '2026-12-31', skip: undefined });
    expect(resumeChanges(rec({ active: false, nextDueDate: TODAY }), TODAY).nextDueDate).toBe(TODAY);
    expect(resumeChanges(rec({ active: false, nextDueDate: '2027-02-01' }), TODAY).nextDueDate).toBe('2027-02-01');
  });
});

describe('recurring transfers', () => {
  const accounts = [makeAccount('hdfc', { openingBalance: 5000, isDefault: true }), makeAccount('mf'), makeAccount('other')];
  it('moves money without touching income or expenses', () => {
    const { transactions } = logCycles(sip({ nextDueDate: '2026-11-01' }), 'all', TODAY, NOW, id);
    expect(transactions).toHaveLength(2);
    expect(computeTotals(transactions)).toEqual({ income: 0, expense: 0, net: 0 });
    const balances = computeAccountBalances(accounts, transactions);
    expect([balances.get('hdfc'), balances.get('mf')]).toEqual([4000, 1000]);
  });
  it('never logs a transfer without a different destination', () => {
    for (const to of [undefined, 'hdfc']) {
      const item = sip({ transferToAccountId: to });
      expect(canLog(item)).toBe(false);
      expect(logCycles(item, 'all', TODAY, NOW, id)).toEqual({ item, transactions: [] });
    }
  });
  it('follows a deleted account, or goes with it when both sides become the same', () => {
    const data = makeDataset({ accounts, recurring: [sip()] });
    expect(deleteAccountAndReassign(data, 'mf', 'other', NOW).recurring[0]).toMatchObject({ transferToAccountId: 'other', extraRev: 2 });
    expect(deleteAccountAndReassign(data, 'hdfc', 'other', NOW).recurring[0]).toMatchObject({ accountId: 'other', transferToAccountId: 'mf' });
    expect(deleteAccountAndReassign(data, 'mf', 'hdfc', NOW).recurring[0].isDeleted).toBe(true);
  });
});

describe('syncing', () => {
  const accounts = [makeAccount('hdfc', { isDefault: true }), makeAccount('mf')];
  let google: FakeGoogle;
  beforeEach(() => {
    google = new FakeGoogle();
    vi.stubGlobal('fetch', google.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('carries the destination to another device through the Details tab', async () => {
    const local = makeDataset({ accounts, recurring: [sip(), rec()] });
    await syncWithSheet('t', 's', local, '₹');
    expect(google.tabs.get('Details')).toHaveLength(2); // header and the transfer only
    expect(google.tabs.get('Recurring Bills')![0]).toEqual(recurringTab.headers);
    const other = await syncWithSheet('t', 's', makeDataset(), '₹');
    expect(other.merged.recurring.find((r) => r.id === 'sip')).toMatchObject({ type: 'transfer', transferToAccountId: 'mf' });
    expect((await syncWithSheet('t', 's', other.merged, '₹')).changed).toBe(false);
  });
  it('reads a Sheet from before the Details tab and leaves its rows alone', async () => {
    const local = makeDataset({ accounts, recurring: [rec()] });
    await syncWithSheet('t', 's', local, '₹');
    google.tabs.delete('Details');
    const before = JSON.stringify(google.tabs.get('Recurring Bills'));
    const r = await syncWithSheet('t', 's', local, '₹');
    expect(r.warnings).toEqual([]);
    expect(JSON.stringify(google.tabs.get('Recurring Bills'))).toBe(before);
    expect(google.tabs.get('Details')).toEqual([detailsTab.headers]);
  });
  it('keeps the destination when an older app version edits the bill', () => {
    const mine = makeDataset({ accounts, recurring: [sip()] });
    const { transferToAccountId: _to, ...old } = sip({ rev: 5, amount: 900 });
    const merged = mergeDatasets(mine, makeDataset({ accounts, recurring: [old] }));
    expect(merged.recurring[0]).toMatchObject({ amount: 900, transferToAccountId: 'mf' });
  });
  it('skips a damaged Details row and repairs it', async () => {
    const local = makeDataset({ accounts, recurring: [sip()] });
    await syncWithSheet('t', 's', local, '₹');
    google.tabs.get('Details')![1][3] = '{broken';
    const r = await syncWithSheet('t', 's', local, '₹');
    expect(r.warnings[0]).toContain('Details');
    expect(r.merged.recurring[0].transferToAccountId).toBe('mf');
    expect(google.tabs.get('Details')![1][3]).toContain('mf');
  });
  it('restores a backup over a later change', () => {
    const data = makeDataset({ accounts, recurring: [sip()] });
    const later = makeDataset({ accounts, recurring: [sip({ transferToAccountId: 'hdfc', extraRev: 7 })] });
    const restored = restoreBackup(createBackup(data, DEFAULT_USER_SETTINGS), later)!.data;
    expect(mergeDatasets(restored, later).recurring[0].transferToAccountId).toBe('mf');
  });
});
