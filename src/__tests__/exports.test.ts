import { describe, expect, it } from 'vitest';
import { RecurringTransaction } from '../types';
import { buildBillsCalendar } from '../utils/ics';
import { buildMonthlySummary, summaryMonths } from '../utils/monthlySummary';
import { makeAccount, makeTx } from './helpers';

const bill = (overrides: Partial<RecurringTransaction> = {}): RecurringTransaction => ({
  id: 'r1', title: 'Netflix', amount: 649, type: 'expense', categoryId: 'cat_fun', frequency: 'monthly', nextDueDate: '2027-01-05',
  active: true, accountId: 'hdfc', paymentMethod: 'UPI', rev: 3, ...overrides,
} as RecurringTransaction);
const ics = (...items: RecurringTransaction[]) =>
  buildBillsCalendar(items, new Date('2026-12-29T10:20:30Z'), (r) => ({ summary: `${r.title} due`, description: 'Line 1\nA, B; C\\D' }));

describe('bill calendar', () => {
  it('writes a repeating all-day event with a reminder', () => {
    const lines = ics(bill()).split('\r\n');
    for (const line of ['BEGIN:VCALENDAR', 'UID:r1@trackwise', 'DTSTAMP:20261229T102030Z', 'SEQUENCE:3', 'DTSTART;VALUE=DATE:20270105',
      'DTEND;VALUE=DATE:20270106', 'RRULE:FREQ=MONTHLY', 'SUMMARY:Netflix due', 'DESCRIPTION:Line 1\\nA\\, B\\; C\\\\D', 'TRIGGER:-PT15H', 'END:VCALENDAR']) {
      expect(lines).toContain(line);
    }
  });
  it('uses the last day of shorter months', () => {
    expect(ics(bill({ nextDueDate: '2027-01-31' }))).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
    expect(ics(bill({ nextDueDate: '2027-01-29' }))).toContain('BYMONTHDAY=28,29;BYSETPOS=-1');
    expect(ics(bill({ nextDueDate: '2028-02-29', frequency: 'yearly' }))).toContain('RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1');
    expect(ics(bill({ nextDueDate: '2027-01-31', frequency: 'weekly' }))).toContain('RRULE:FREQ=WEEKLY\r\n');
  });
  it('leaves out income, paused and deleted items', () => {
    expect(ics(bill({ type: 'income' }), bill({ active: false }), bill({ isDeleted: true }))).not.toContain('VEVENT');
    expect(ics(bill({ type: 'transfer' }))).toContain('VEVENT');
  });
  it('folds long lines by bytes', () => {
    const text = ics(bill({ title: '₹ बिजली का बिल '.repeat(12).trim() }));
    for (const line of text.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(text.replace(/\r\n /g, '')).toContain(`SUMMARY:${'₹ बिजली का बिल '.repeat(12).trim()} due`);
  });
});

describe('monthly summary', () => {
  const data = {
    accounts: [makeAccount('hdfc', { openingBalance: 1000, isDefault: true }), makeAccount('icici'), makeAccount('old', { isArchived: true })],
    categories: [{ id: 'cat_food', name: 'Food', icon: 'x', color: '#000', type: 'expense' as const }],
    transactions: [
      makeTx({ date: '2026-11-10', type: 'income', categoryId: 'cat_salary', amount: 5000 }),
      makeTx({ date: '2026-11-11', categoryId: 'cat_food', amount: 1000, owed: [{ id: 'o', person: 'A', amount: 250 }] }),
      makeTx({ date: '2026-11-12', categoryId: 'cat_gone', amount: 250 }),
      makeTx({ date: '2026-11-13', type: 'transfer', amount: 300, transferToAccountId: 'icici' }),
      makeTx({ date: '2026-12-01', categoryId: 'cat_food', amount: 40 }),
    ],
  };
  it('shows a finished month with its closing balances', () => {
    expect(buildMonthlySummary('2026-11', '2026-12-29', data)).toMatchObject({
      income: 5000, expense: 1000, net: 4000, savingsRate: 80, count: 4, totalBalance: 4750, isCurrentMonth: false,
      categories: [{ name: 'Food', amount: 750, percent: 75 }, { name: 'Uncategorized', amount: 250, percent: 25 }],
      accounts: [{ name: 'HDFC', balance: 4450 }, { name: 'ICICI', balance: 300 }],
    });
  });
  it('shows the current month with the balances now', () => {
    expect(buildMonthlySummary('2026-12', '2026-12-29', data)).toMatchObject({ income: 0, savingsRate: null, totalBalance: 4710 });
  });
  it('lists the months to choose from', () => {
    expect(summaryMonths([...data.transactions, makeTx({ date: '2027-03-01' })], '2026-12-29')).toEqual(['2026-12', '2026-11']);
    expect(summaryMonths([], '2026-12-29')).toEqual(['2026-12']);
  });
});
