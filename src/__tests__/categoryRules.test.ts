import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../constants/defaults';
import { rulesTab } from '../services/sheets/schema';
import { CategoryRule } from '../types';
import { categoryFor, compilePattern, suggestPattern } from '../utils/categoryRules';
import { BuildOptions, buildImportRows, detectTransfers, ImportDefaults, toConversions, toTransactions } from '../utils/csvImport';
import { computeAccountBalances, computeTotals } from '../utils/accounts';
import { makeAccount, makeTx, NOW } from './helpers';

const rule = (pattern: string, categoryId: string, createdAt = NOW): CategoryRule => ({ id: pattern, pattern, categoryId, createdAt });
const find = (text: string, rules: CategoryRule[] = [], type: 'expense' | 'income' = 'expense') =>
  categoryFor(text, type, rules, DEFAULT_CATEGORIES);

describe('category rules', () => {
  it.each([
    ['UPI-SWIGGY-12345@ybl', 'cat_food'],
    ['POS 4567 ZOMATO LTD', 'cat_food'],
    ['Swiggy Instamart order', 'cat_groceries'], // the longer match wins
    ['UBER INDIA SYSTEMS', 'cat_transport'],
    ['DELHI METRO RAIL', 'cat_transport'],
    ['TUBER SHOP', undefined], // not "UBER"
    ['Something else', undefined],
  ])('knows %s without any setup', (text, expected) => expect(find(text)).toBe(expected));

  it('prefers saved rules, then the longest match, then the newest', () => {
    expect(find('SWIGGY', [rule('SWIG', 'cat_shopping')])).toBe('cat_shopping');
    expect(find('ACME STORES', [rule('ACME', 'cat_food'), rule('ACME STORES', 'cat_shopping')])).toBe('cat_shopping');
    expect(find('ACME', [rule('ACME', 'cat_food', '2026-01-01'), rule('acme', 'cat_health', '2026-02-01')])).toBe('cat_health');
  });

  it('skips deleted rules, missing categories and categories of the wrong type', () => {
    expect(find('ACME', [{ ...rule('ACME', 'cat_food'), isDeleted: true }])).toBeUndefined();
    expect(find('ACME', [rule('ACME', 'cat_gone')])).toBeUndefined();
    expect(find('ACME', [rule('ACME', 'cat_food')], 'income')).toBeUndefined();
  });

  it('accepts words and regular expressions, and refuses ones that match everything or hang', () => {
    expect(compilePattern('uber|metro')!.test('DELHI METRO')).toBe(true);
    expect(compilePattern('^UPI.*RENT$')!.test('UPI JOHN RENT')).toBe(true);
    expect(compilePattern('C++')!.test('learn c++ now')).toBe(true);
    for (const bad of ['', '  ', 'SWIGGY|', '.*', '(a+)+$', 'x'.repeat(201)]) expect(compilePattern(bad)).toBeNull();
  });

  it('suggests the merchant from a narration', () => {
    expect(suggestPattern('UPI-SWIGGY BANGALORE-998877@ybl')).toBe('SWIGGY');
    expect(suggestPattern('POS 401200XX1234 RELIANCE FRESH')).toBe('RELIANCE');
  });

  it('survives a round trip through the Sheet', () => {
    const saved = { ...rule('=SWIGGY|ZOMATO', 'cat_food'), updatedAt: NOW, isDeleted: false, rev: 2 };
    const row = rulesTab.serialize(saved, { nowIso: NOW, currencySymbol: '₹', balances: new Map() });
    const read = row.map((c) => (typeof c === 'string' && c.startsWith("'") ? c.slice(1) : c === 'FALSE' ? false : c));
    expect(rulesTab.parse(read)).toMatchObject({ kind: 'ok', item: saved });
  });
});

describe('self-transfers in a statement', () => {
  const accounts = [
    makeAccount('hdfc', { openingBalance: 10000 }),
    makeAccount('card', { type: 'credit_card' }),
    makeAccount('cash', { type: 'cash' }),
  ];
  const mapping = { date: 0, description: 1, debit: 2, credit: 3, amount: -1, reference: -1, indicator: -1 };
  const load = (rows: string[][], extra: Partial<BuildOptions> = {}) =>
    buildImportRows(rows, { mapping, dateOrder: 'DMY', accountId: 'hdfc', existing: [], accounts, ...extra });
  const defaults: ImportDefaults = {
    accountId: 'hdfc', paymentMethod: 'UPI', expenseCategoryId: 'cat_food', incomeCategoryId: 'cat_salary', fileName: 'x.csv', accounts,
  };
  const hint = (title: string, type: 'expense' | 'income' = 'expense', accountId = 'hdfc') =>
    detectTransfers([{ index: 0, date: '2026-11-05', amount: 500, type, title }], accountId, [], accounts).get(0);

  it.each([
    ['CREDIT CARD BILL PAYMENT', 'expense', 'hdfc', 'card'],
    ['BIL/ONL/CC PAYMENT/HDFC', 'expense', 'hdfc', 'card'],
    ['UPI-CRED CLUB-cred@axis', 'expense', 'hdfc', 'card'],
    ['PAYMENT RECEIVED THANK YOU', 'income', 'card', 'hdfc'],
    ['ATM WDL MG ROAD', 'expense', 'hdfc', 'cash'],
    ['IMPS SELF TRANSFER', 'expense', 'hdfc', ''], // could be either of two accounts
  ] as const)('suggests %s', (title, type, account, other) =>
    expect(hint(title, type, account)).toMatchObject({ reason: 'keyword', otherAccountId: other })
  );

  it.each(['SWIGGY', 'NETFLIX AUTOPAY', 'CREDIT INTEREST', 'SELF SERVICE LAUNDRY', 'NEFT FROM ACME'])('leaves %s alone', (title) =>
    expect(hint(title)).toBeUndefined()
  );

  it('matches opposite amounts on the same day, one to one, in other accounts only', () => {
    const existing = [
      makeTx({ id: 'half', accountId: 'card', type: 'income', amount: 500, date: '2026-11-05' }),
      makeTx({ accountId: 'hdfc', type: 'income', amount: 700, date: '2026-11-05' }), // same account
      makeTx({ accountId: 'card', type: 'expense', amount: 800, date: '2026-11-05' }), // same direction
      makeTx({ accountId: 'card', type: 'income', amount: 900, date: '2026-11-06' }), // another day
    ];
    const rows = load([500, 500, 700, 800, 900].map((n) => ['05/11/2026', 'NEFT X', String(n), '']), { existing });
    expect(rows.map((r) => r.transferHint?.matchId)).toEqual(['half', undefined, undefined, undefined, undefined]);
  });

  it('is only a suggestion, and asks for the account when it is unknown', () => {
    const row = ['05/11/2026', 'SELF TRANSFER', '500', ''];
    expect(toTransactions(load([row]), defaults)[0]).toMatchObject({ type: 'expense', categoryId: 'cat_food' });
    expect(load([row], { overrides: { 0: { transferWith: '' } } })[0]).toMatchObject({ status: 'needs_account', unresolved: true, selected: false });
    const [out] = toTransactions(load([row], { overrides: { 0: { transferWith: 'card' } } }), defaults);
    expect(out).toMatchObject({ type: 'transfer', categoryId: '', accountId: 'hdfc', transferToAccountId: 'card' });
  });

  it('records money coming in from cash with a method that fits', () => {
    const [into] = toTransactions(load([['05/11/2026', 'CASH DEPOSIT', '', '500']], { overrides: { 0: { transferWith: 'cash' } } }), defaults);
    expect(into).toMatchObject({ type: 'transfer', accountId: 'cash', transferToAccountId: 'hdfc', paymentMethod: 'Cash' });
  });

  it('joins the half that is already recorded, so nothing is counted twice', () => {
    const half = makeTx({ id: 'half', accountId: 'card', type: 'income', amount: 500, date: '2026-11-05' });
    const statement = [['05/11/2026', 'CC PAYMENT', '500', '']];
    const rows = load(statement, { existing: [half], overrides: { 0: { transferWith: 'card' } } });
    expect(toTransactions(rows, defaults)).toEqual([]);
    const [{ id, changes }] = toConversions(rows, defaults);
    expect(id).toBe('half');
    const joined = { ...half, ...changes };
    expect(computeTotals([joined])).toEqual({ income: 0, expense: 0, net: 0 });
    expect(Object.fromEntries(computeAccountBalances(accounts, [joined]))).toMatchObject({ hdfc: 9500, card: 500 });
    // Importing either statement again recognises it
    expect(load(statement, { existing: [joined] })[0]).toMatchObject({ status: 'duplicate', isRecordedTransfer: true });
    expect(load([['05/11/2026', 'THANK YOU', '', '500']], { existing: [joined], accountId: 'card' })[0].status).toBe('duplicate');
    // but not a payment in the opposite direction
    expect(load([['05/11/2026', 'REFUND', '', '500']], { existing: [joined] })[0].status).toBe('ready');
  });

  it('uses a row category over a rule, and a rule over the default', () => {
    const rows = [['05/11/2026', 'SWIGGY', '5', ''], ['05/11/2026', 'SWIGGY 2', '5', ''], ['05/11/2026', 'XYZ', '5', '']];
    const items = toTransactions(
      load(rows, { categorize: (text, type) => find(text, [], type), overrides: { 1: { categoryId: 'cat_health' } } }),
      { ...defaults, expenseCategoryId: 'cat_shopping' }
    );
    expect(items.map((t) => t.categoryId)).toEqual(['cat_food', 'cat_health', 'cat_shopping']);
  });
});
