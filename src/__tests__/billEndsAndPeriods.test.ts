import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecurringTransaction } from '../types';
import { billShortages } from '../utils/billForecast';
import { buildBillsCalendar, calendarBills } from '../utils/ics';
import { cleanExtras } from '../utils/extras';
import { monthOfPeriod, periodForMonth, periodLabel } from '../utils/period';
import {
  currentSkip, dueDates, isFinished, isLive, isRestarting, logCycles, remainingPayments, resumeChanges, skipChanges, undoSkipChanges,
} from '../utils/recurring';
import { syncWithSheet } from '../services/googleSheetsService';
import { FakeGoogle } from './fakeGoogle';
import { makeAccount, makeDataset, NOW } from './helpers';

const TODAY = '2026-12-20';
let n = 0;
const id = () => `new${++n}`;
const emi = (o: Partial<RecurringTransaction> = {}): RecurringTransaction => ({
  id: 'emi', title: 'Phone EMI', amount: 2000, type: 'expense', categoryId: 'cat_shopping', accountId: 'hdfc', paymentMethod: 'UPI',
  frequency: 'monthly', nextDueDate: '2026-12-05', startDate: '2026-01-05', active: true, updatedAt: NOW, rev: 1, isDeleted: false, ...o,
});

describe('a set number of payments', () => {
  it('counts down and stops after the last one', () => {
    let item = emi({ paymentsLeft: 2 });
    expect(remainingPayments(item)).toEqual({ count: 2, last: '2027-01-05' });
    item = logCycles(item, 'one', TODAY, NOW, id).item;
    expect(item).toMatchObject({ paymentsLeft: 1, nextDueDate: '2027-01-05' });
    item = logCycles(item, 'one', '2027-01-05', NOW, id).item;
    expect(item.paymentsLeft).toBe(0);
    expect([isFinished(item), isLive(item), remainingPayments(item)]).toEqual([true, false, null]);
    expect(dueDates(item, '2030-01-01')).toEqual([]);
    expect(logCycles(item, 'all', '2030-01-01', NOW, id).transactions).toEqual([]);
  });
  it('never catches up more payments than are left', () => {
    const { item, transactions } = logCycles(emi({ nextDueDate: '2026-08-31', paymentsLeft: 3 }), 'all', TODAY, NOW, id);
    expect(transactions.map((t) => t.date)).toEqual(['2026-08-31', '2026-09-30', '2026-10-31']);
    expect(item.paymentsLeft).toBe(0);
  });
  it('ends later when a cycle is skipped', () => {
    const item = { ...emi({ paymentsLeft: 2 }), ...skipChanges(emi({ paymentsLeft: 2 }), 1) };
    expect(remainingPayments(item)).toEqual({ count: 2, last: '2027-02-05' });
  });
});

describe('an end date', () => {
  it('includes a payment due on the end date itself, and nothing after', () => {
    const item = emi({ endDate: '2027-02-05' });
    expect(remainingPayments(item)).toEqual({ count: 3, last: '2027-02-05' });
    expect(remainingPayments(emi({ endDate: '2027-02-04' }))?.count).toBe(2);
    expect(dueDates(item, '2028-01-01')).toEqual(['2026-12-05', '2027-01-05', '2027-02-05']);
    expect(isFinished(logCycles(item, 'all', '2028-01-01', NOW, id).item)).toBe(true);
  });
  it('can be skipped past the end and brought back', () => {
    const item = emi({ endDate: '2027-01-31' });
    const skipped = { ...item, ...skipChanges(item, 2) };
    expect([isFinished(skipped), currentSkip(skipped)?.cycles, isRestarting(skipped, '2027-02-03')]).toEqual([true, 2, false]);
    expect(isFinished({ ...skipped, ...undoSkipChanges(skipped) })).toBe(false);
  });
  it('is finished when it ended during a pause', () => {
    const item = emi({ active: false, nextDueDate: '2026-08-05', endDate: '2026-10-05' });
    expect(isFinished({ ...item, ...resumeChanges(item, TODAY) })).toBe(true);
  });
});

it('leaves items without an end alone', () => {
  expect([isFinished(emi()), isLive(emi()), remainingPayments(emi())]).toEqual([false, true, null]);
  expect(logCycles(emi(), 'one', TODAY, NOW, id).item).not.toHaveProperty('paymentsLeft');
});

it('leaves finished payments out of the forecast', () => {
  const accounts = [makeAccount('hdfc', { isDefault: true })];
  const shortBy = (item: RecurringTransaction) =>
    billShortages(accounts, new Map([['hdfc', 0]]), new Map(), [item], TODAY)[0]?.totalShort;
  expect(shortBy(emi())).toBe(4000); // overdue, and again on 5 January
  expect(shortBy(emi({ paymentsLeft: 1 }))).toBe(2000);
  expect(shortBy(emi({ endDate: '2026-12-31' }))).toBe(2000);
  expect(shortBy(emi({ paymentsLeft: 0 }))).toBeUndefined();
});

it('ends the calendar event too', () => {
  const file = (o: Partial<RecurringTransaction>) => buildBillsCalendar([emi(o)], new Date(NOW), () => ({ summary: 's', description: 'd' }));
  expect(file({ paymentsLeft: 9 })).toContain('RRULE:FREQ=MONTHLY;COUNT=9\r\n');
  expect(file({ endDate: '2027-06-05' })).toContain('RRULE:FREQ=MONTHLY;UNTIL=20270605\r\n');
  expect(calendarBills([emi({ paymentsLeft: 0 })])).toEqual([]);
});

describe('syncing the end', () => {
  let google: FakeGoogle;
  beforeEach(() => {
    google = new FakeGoogle();
    vi.stubGlobal('fetch', google.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reaches another device, including a count of 0', async () => {
    const accounts = [makeAccount('hdfc', { isDefault: true })];
    const recurring = [emi({ paymentsLeft: 0 }), emi({ id: 'rent', endDate: '2027-06-05' })];
    await syncWithSheet('t', 's', makeDataset({ accounts, recurring }), '₹');
    const other = await syncWithSheet('t', 's', makeDataset(), '₹');
    expect(other.merged.recurring.find((r) => r.id === 'emi')?.paymentsLeft).toBe(0);
    expect(other.merged.recurring.find((r) => r.id === 'rent')?.endDate).toBe('2027-06-05');
  });
  it('ignores damaged values', () => {
    const cleaned = cleanExtras(emi({ paymentsLeft: -1, endDate: 'soon' }));
    expect([cleaned.paymentsLeft, cleaned.endDate]).toEqual([undefined, undefined]);
  });
});

describe('periods', () => {
  it('uses the ready-made periods for this month and last month', () => {
    expect(periodForMonth('2026-12', TODAY)).toEqual({ dateRange: 'this_month' });
    expect(periodForMonth('2026-11', TODAY)).toEqual({ dateRange: 'last_month' });
    expect(periodForMonth('2024-02', TODAY)).toEqual({ dateRange: 'custom', customStartDate: '2024-02-01', customEndDate: '2024-02-29' });
    expect(periodForMonth('2026-12', '2027-01-31')).toEqual({ dateRange: 'last_month' });
  });
  it('recognises and names a whole month', () => {
    const feb = periodForMonth('2024-02', TODAY);
    expect([monthOfPeriod(feb, TODAY), periodLabel(feb, TODAY)]).toEqual(['2024-02', 'Feb 2024']);
    expect([monthOfPeriod({ dateRange: 'last_month' }, '2027-01-31'), periodLabel({ dateRange: 'last_month' }, TODAY)]).toEqual(['2026-12', 'Last Month']);
    const part = { ...feb, customEndDate: '2024-02-28' };
    expect([monthOfPeriod(part, TODAY), periodLabel(part, TODAY)]).toEqual([null, 'Custom Range']);
    expect(monthOfPeriod({ dateRange: 'all' }, TODAY)).toBeNull();
    expect(monthOfPeriod({ dateRange: 'custom' }, TODAY)).toBeNull();
  });
});
