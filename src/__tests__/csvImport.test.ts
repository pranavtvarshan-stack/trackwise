import { describe, expect, it } from 'vitest';
import {
  buildImportRows,
  BuildOptions,
  CsvRow,
  detectColumns,
  findHeaderRow,
  parseAmount,
  parseCsv,
  toTransactions,
} from '../utils/csvImport';
import { detectDateOrder, parseFlexibleDate } from '../utils/dates';
import { Transaction } from '../types';
import { makeTx } from './helpers';

const HDFC = `HDFC BANK Ltd.,,,,,,
Account No :,1234,,,,,
Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance
05/11/26,"UPI-SWIGGY, BANGALORE",0000451,05/11/26,"1,250.50",,48749.50
06/11/26,SALARY ACME,0000452,06/11/26,,"85,000.00",133749.50
13/11/26,ATM CASH,0000000000,13/11/26,2000.00,0.00,131749.50
********,********,,,,,`;

function load(csv: string, extra: Partial<BuildOptions> = {}): CsvRow[] {
  const all = parseCsv(csv);
  const header = findHeaderRow(all);
  const mapping = detectColumns(all[header]);
  const rows = all.slice(header + 1);
  const { order } = detectDateOrder(rows.map((r) => r[mapping.date] ?? ''));
  return buildImportRows(rows, { mapping, dateOrder: order, accountId: 'hdfc', existing: [], ...extra });
}

const defaults = {
  accountId: 'hdfc', paymentMethod: 'UPI', expenseCategoryId: 'cat_food', incomeCategoryId: 'cat_salary', fileName: 'x.csv',
};
const save = (rows: CsvRow[]): Transaction[] => toTransactions(rows, defaults).map((t) => makeTx(t));

describe('reading CSV files', () => {
  it('handles quotes, escaped quotes, line breaks, BOM and semicolons', () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""\nz",2\r\n\r\n')).toEqual([['a', 'b'], ['x, "y"\nz', '2']]);
    expect(parseCsv('a;b\n1,5;2')).toEqual([['a', 'b'], ['1,5', '2']]);
  });

  it('finds the header below a statement preamble', () => {
    expect(findHeaderRow(parseCsv(HDFC))).toBe(2);
  });

  it.each([
    ['Txn Date,Value Date,Description,Ref No./Cheque No.,Debit,Credit,Balance', { date: 0, description: 2, reference: 3, debit: 4, credit: 5, amount: -1 }],
    ['S No.,Value Date,Transaction Date,Cheque Number,Transaction Remarks,Withdrawal Amount (INR ),Deposit Amount (INR ),Balance (INR )', { date: 2, description: 4, debit: 5, credit: 6, amount: -1 }],
    ['Date,Payee,Amount,Dr/Cr', { date: 0, description: 1, amount: 2, indicator: 3, debit: -1, credit: -1 }],
  ])('maps %s', (header, expected) => {
    expect(detectColumns(header.split(','))).toMatchObject(expected);
  });

  it.each([
    ['₹1,234.50', 1234.5, null, null],
    ['Rs. 500', 500, null, null],
    ['-500', 500, '-', null],
    ['(500.00)', 500, '-', null],
    ['+200', 200, '+', null],
    ['1,000.00 Dr', 1000, null, 'expense'],
    ['1,000.00 (Cr)', 1000, null, 'income'],
  ])('reads the amount %s', (raw, value, sign, marker) => {
    expect(parseAmount(raw)).toEqual({ value, sign, marker });
  });

  it.each(['', 'abc', '12-34', '1.2.3', '****'])('rejects the amount "%s"', (raw) => {
    expect(parseAmount(raw)).toBeNull();
  });
});

describe('income or expense, per row', () => {
  it('uses withdrawal and deposit columns', () => {
    const rows = load(HDFC);
    expect(rows.map((r) => [r.type, r.amount, r.date, r.status])).toEqual([
      ['expense', 1250.5, '2026-11-05', 'ready'],
      ['income', 85000, '2026-11-06', 'ready'],
      ['expense', 2000, '2026-11-13', 'ready'],
      [null, null, null, 'blank'],
    ]);
    expect(save(rows).map((t) => t.categoryId)).toEqual(['cat_food', 'cat_salary', 'cat_food']);
  });

  it('uses signed amounts', () => {
    const rows = load('Date,Description,Amount\n2026-01-01,Tea,-20\n2026-01-02,Refund,15\n2026-01-03,Gift,+5');
    expect(rows.map((r) => r.type)).toEqual(['expense', 'income', 'income']);
  });

  it('uses a Dr/Cr column', () => {
    const rows = load('Date,Description,Amount,Dr/Cr\n2026-01-01,Tea,20,DR\n2026-01-02,Pay,15,CR');
    expect(rows.map((r) => r.type)).toEqual(['expense', 'income']);
  });

  it('asks instead of guessing when nothing shows the direction', () => {
    const csv = 'Date,Description,Amount\n2026-01-01,Tea,20\n2026-01-02,Pay,15';
    const rows = load(csv);
    expect(rows.every((r) => r.status === 'needs_type' && r.unresolved && !r.selected)).toBe(true);
    expect(load(csv, { overrides: { 0: { type: 'income' } } })[0]).toMatchObject({ type: 'income', status: 'ready', selected: true });
  });

  it('lets the user override a detected type', () => {
    expect(load(HDFC, { overrides: { 0: { type: 'income' } } })[0].type).toBe('income');
  });
});

describe('dates', () => {
  it.each([
    ['2026-11-05', '2026-11-05'], ['05/11/2026', '2026-11-05'], ['05-11-26', '2026-11-05'], ['5 Nov 2026', '2026-11-05'],
    ['05-Nov-26', '2026-11-05'], ['Nov 5, 2026', '2026-11-05'], ['05/11/2026 14:30:00', '2026-11-05'], ['20261105', '2026-11-05'],
  ])('reads %s', (raw, iso) => expect(parseFlexibleDate(raw, 'DMY')).toBe(iso));

  it.each(['', 'yesterday', '31/02/2026', '2026-13-01', '11/25/2026', '46000', '5 Foo 2026'])('rejects "%s"', (raw) => {
    expect(parseFlexibleDate(raw, 'DMY')).toBeNull();
  });

  it('detects month-first files and reports when it cannot tell', () => {
    expect(detectDateOrder(['01/02/2026', '01/25/2026'])).toEqual({ order: 'MDY', ambiguous: false });
    expect(detectDateOrder(['01/02/2026', '03/04/2026'])).toEqual({ order: 'DMY', ambiguous: true });
    expect(parseFlexibleDate('01/02/2026', null)).toBeNull();
  });

  it('flags unrecognised dates, never using today, until fixed or skipped', () => {
    const csv = 'Date,Description,Debit,Credit\nsoon,Tea,20,\n2026-01-02,Pay,,15';
    const [bad, good] = load(csv);
    expect(bad).toMatchObject({ date: null, status: 'invalid_date', selected: false, unresolved: true });
    expect(good.selected).toBe(true);
    expect(toTransactions([bad, good], defaults)).toHaveLength(1);
    expect(load(csv, { overrides: { 0: { date: '2026-01-01' } } })[0]).toMatchObject({ status: 'ready', date: '2026-01-01' });
    expect(load(csv, { overrides: { 0: { include: false } } })[0]).toMatchObject({ unresolved: false, selected: false });
  });
});

describe('duplicates', () => {
  it('importing the same file twice adds nothing', () => {
    const existing = save(load(HDFC));
    expect(existing).toHaveLength(3);
    const again = load(HDFC, { existing });
    expect(again.filter((r) => r.status === 'duplicate')).toHaveLength(3);
    expect(toTransactions(again, defaults)).toHaveLength(0);
  });

  it('still recognises rows after the user edits the imported transaction', () => {
    const existing = save(load(HDFC)).map((t) => ({ ...t, title: 'Dinner', type: 'income' as const, date: '2026-11-04', amount: 1 }));
    expect(toTransactions(load(HDFC, { existing }), defaults)).toHaveLength(0);
  });

  it('matches manual entries, ignoring case and punctuation', () => {
    const existing = [makeTx({ date: '2026-11-06', amount: 85000, title: 'Salary - Acme', type: 'income' })];
    expect(load(HDFC, { existing })[1].status).toBe('duplicate');
  });

  it('only looks at the chosen account and ignores deleted transactions', () => {
    const existing = save(load(HDFC));
    expect(toTransactions(load(HDFC, { existing, accountId: 'sbi' }), defaults)).toHaveLength(3);
    const deleted = existing.map((t) => ({ ...t, isDeleted: true }));
    expect(toTransactions(load(HDFC, { existing: deleted }), defaults)).toHaveLength(3);
  });

  it('keeps two genuine identical purchases, then recognises both', () => {
    const csv = 'Date,Description,Debit,Credit\n2026-01-01,Metro,40,\n2026-01-01,Metro,40,';
    const existing = save(load(csv));
    expect(existing).toHaveLength(2);
    expect(toTransactions(load(csv, { existing }), defaults)).toHaveLength(0);
    expect(toTransactions(load(csv, { existing: existing.slice(0, 1) }), defaults)).toHaveLength(1);
  });

  it('treats different bank references as different payments', () => {
    const file = (ref: string) => `Date,Description,Ref No,Debit,Credit\n2026-01-01,Metro,${ref},40,`;
    const existing = save(load(file('A1')));
    expect(load(file('A2'), { existing })[0].status).toBe('ready');
    expect(load(file('A1'), { existing })[0].status).toBe('duplicate');
  });

  it('can be imported anyway if the user insists', () => {
    const existing = save(load(HDFC));
    expect(toTransactions(load(HDFC, { existing, overrides: { 0: { include: true } } }), defaults)).toHaveLength(1);
  });
});
