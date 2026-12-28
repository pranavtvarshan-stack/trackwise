import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkPin, clearLeft, isAwayTooLong, markLeft, readLock, removeLock, setPin, shouldLockOnOpen, updateLock, waitMs,
} from '../services/appLock';
import { NEARLY_FULL_PERCENT, syncWithSheet } from '../services/googleSheetsService';
import { googleFetch } from '../services/sheets/googleApi';
import { backupDue } from '../utils/backupReminder';
import { buildBillsCalendar } from '../utils/ics';
import { cleanExtras } from '../utils/extras';
import { FakeGoogle } from './fakeGoogle';
import { makeDataset, NOW } from './helpers';
import { RecurringTransaction } from '../types';

describe('app lock', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('stores no PIN, and accepts only the right one', async () => {
    await setPin('2468');
    expect(JSON.stringify(readLock())).not.toContain('2468');
    expect(await checkPin('1357')).toBe(false);
    expect(await checkPin('2468')).toBe(true);
  });

  it('refuses a PIN that is not 4 to 8 digits', async () => {
    await expect(setPin('123')).rejects.toThrow();
    await expect(setPin('12a4')).rejects.toThrow();
    expect(readLock()).toBeNull();
  });

  it('makes each wrong PIN after the fifth wait longer, even for the right one', async () => {
    await setPin('2468');
    let now = 1_000_000;
    for (let i = 0; i < 4; i++) await checkPin('0000', now);
    expect(waitMs(now)).toBe(0);
    await checkPin('0000', now);
    expect(waitMs(now)).toBe(30_000);
    expect(await checkPin('2468', now + 1000)).toBe(false);
    now += 30_000;
    await checkPin('0000', now);
    expect(waitMs(now)).toBe(60_000);
    now += 60_000;
    expect(await checkPin('2468', now)).toBe(true);
    await checkPin('0000', now);
    expect(waitMs(now)).toBe(0);
  });

  it('keeps the other choices when the PIN changes', async () => {
    await setPin('2468');
    updateLock({ minutes: 15, credentialId: 'abc' });
    await setPin('97531');
    expect(readLock()).toMatchObject({ minutes: 15, credentialId: 'abc' });
    expect(await checkPin('2468')).toBe(false);
  });

  it('locks a freshly opened app, but not a page that just reloaded', async () => {
    expect(shouldLockOnOpen()).toBe(false); // the lock is off
    await setPin('2468');
    updateLock({ minutes: 0 });
    expect(shouldLockOnOpen()).toBe(true);
    markLeft(1_000_000);
    expect(shouldLockOnOpen(1_003_000)).toBe(false);
    expect(shouldLockOnOpen(1_010_000)).toBe(true);
    clearLeft();
    expect(shouldLockOnOpen(1_003_000)).toBe(true);
    removeLock();
    expect(shouldLockOnOpen()).toBe(false);
  });

  it('counts the time away, and does not trust a clock that was set back', () => {
    markLeft(1_000_000);
    expect(isAwayTooLong(1, 1_059_000)).toBe(false);
    expect(isAwayTooLong(1, 1_060_000)).toBe(true);
    expect(isAwayTooLong(1, 900_000)).toBe(true);
  });
});

describe('backup reminder', () => {
  const now = new Date('2026-12-29T10:00:00Z');
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const due = (o: Partial<Parameters<typeof backupDue>[0]>) =>
    backupDue({ lastBackup: null, snoozedAt: null, transactions: [{ createdAt: ago(100) }], isSynced: false, now, ...o });

  it('reminds after 30 days offline and 90 days with Google', () => {
    expect(due({ lastBackup: ago(29) })).toBeNull();
    expect(due({ lastBackup: ago(30) })).toBe(30);
    expect(due({ lastBackup: ago(30), isSynced: true })).toBeNull();
    expect(due({ lastBackup: ago(90), isSynced: true })).toBe(90);
  });
  it('counts from the first entry if there never was a backup', () => {
    expect(due({})).toBe(100);
    expect(due({ transactions: [{ createdAt: ago(3) }, { createdAt: ago(10) }] })).toBeNull();
    expect(due({ transactions: [] })).toBeNull();
  });
  it('stays quiet for a week after Later', () => {
    expect(due({ snoozedAt: ago(6) })).toBeNull();
    expect(due({ snoozedAt: ago(7) })).toBe(100);
  });
});

describe('Sheet size', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('adds up every tab, empty cells included', async () => {
    const google = new FakeGoogle();
    vi.stubGlobal('fetch', google.fetch);
    expect((await syncWithSheet('t', 'S', makeDataset(), '₹')).percentFull).toBe(0);
    google.gridSize = { rowCount: 26_000, columnCount: 26 };
    const { percentFull } = await syncWithSheet('t', 'S', makeDataset(), '₹');
    expect(percentFull).toBeCloseTo((26_000 * 26 * google.tabs.size * 100) / 10_000_000);
    expect(percentFull).toBeGreaterThan(NEARLY_FULL_PERCENT);
  });

  it('says what to do when Google refuses because the Sheet is full', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const message = 'This action would increase the number of cells in the workbook above the limit of 10000000 cells.';
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: { message } }), { status: 400 }));
    await expect(googleFetch('t', 'https://sheets.googleapis.com/x', 'Adding rows')).rejects.toThrow(/Sheet is full.*still saved on this device/);
  });
});

it('puts the real due day in the calendar file, and drops a damaged one', () => {
  const bill = {
    id: 'r', title: 'Rent', amount: 1, type: 'expense', categoryId: 'c', accountId: 'a', paymentMethod: 'UPI', frequency: 'monthly',
    nextDueDate: '2027-02-28', startDate: '2027-01-31', active: true, billDay: 31, updatedAt: NOW, rev: 1, isDeleted: false,
  } as RecurringTransaction;
  expect(buildBillsCalendar([bill], new Date(NOW), () => ({ summary: 's', description: 'd' }))).toContain('BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
  expect(cleanExtras(bill).billDay).toBe(31);
  expect(cleanExtras({ ...bill, billDay: 99 }).billDay).toBeUndefined();
});
