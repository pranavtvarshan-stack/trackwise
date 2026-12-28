import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { billPayment, cardBill, cardStatus, interestEstimate, currentCycle, nextDueDate } from '../utils/creditCards';
import { ADJUSTMENT_CATEGORY, adjustmentTransaction, balanceAdjustment } from '../utils/reconcile';
import { bump, computeAccountBalances, computeTotals } from '../utils/accounts';
import { syncWithSheet } from '../services/googleSheetsService';
import { accountsTab } from '../services/sheets/schema';
import { mergeDatasets } from '../services/sheets/merge';
import { FakeGoogle } from './fakeGoogle';
import { makeAccount, makeDataset, makeTx, NOW } from './helpers';

const TODAY = '2026-12-20';
const card = makeAccount('card', { type: 'credit_card', creditLimit: 10000, statementDay: 15, dueDay: 5 });
const bank = makeAccount('hdfc', { isDefault: true, openingBalance: 1000 });
const cash = makeAccount('cash', { type: 'cash' });

describe('card cycles', () => {
  it.each([
    [15, '2026-12-20', '2026-12-16', '2027-01-15'],
    [15, '2026-12-15', '2026-11-16', '2026-12-15'], // the statement day still belongs to its own statement
    [15, '2026-12-16', '2026-12-16', '2027-01-15'],
    [31, '2027-02-10', '2027-02-01', '2027-02-28'],
    [31, '2027-03-01', '2027-03-01', '2027-03-31'],
    [30, '2028-02-29', '2028-01-31', '2028-02-29'],
    [1, '2026-12-01', '2026-11-02', '2026-12-01'],
  ])('statement day %i on %s', (day, today, start, end) => expect(currentCycle(day, today)).toEqual({ start, end }));

  it.each([
    [5, '2026-12-20', '2027-01-05'],
    [20, '2026-12-20', '2026-12-20'],
    [31, '2027-02-10', '2027-02-28'],
  ])('due day %i on %s', (day, today, due) => expect(nextDueDate(day, today)).toBe(due));

  it('works out utilisation and unbilled spending', () => {
    const txs = [
      makeTx({ accountId: 'card', amount: 2000, date: '2026-12-10' }), // already billed
      makeTx({ accountId: 'card', amount: 500, date: '2026-12-18' }),
      makeTx({ accountId: 'hdfc', amount: 99, date: '2026-12-18' }),
      makeTx({ accountId: 'hdfc', type: 'transfer', transferToAccountId: 'card', amount: 100, date: '2026-12-19' }),
    ];
    const balance = computeAccountBalances([card, bank], txs).get('card')!;
    expect(cardStatus(card, balance, txs, TODAY)).toEqual({
      used: 2400, extra: 0, available: 7600, utilization: 24, cycle: { start: '2026-12-16', end: '2027-01-15', spent: 500 }, dueDate: '2027-01-05',
    });
  });
  it('copes with a card in credit, over its limit, or without details', () => {
    expect(cardStatus(card, 300, [], TODAY)).toMatchObject({ used: 0, extra: 300, available: 10300, utilization: 0 });
    expect(cardStatus(card, -12000, [], TODAY)).toMatchObject({ utilization: 120, available: -2000 });
    expect(cardStatus(makeAccount('c', { type: 'credit_card' }), -50, [], TODAY)).toEqual({ used: 50, extra: 0 });
  });
  it('follows a bill from statement to payment', () => {
    const buy = makeTx({ accountId: 'card', amount: 10000, date: '2027-01-05' });
    const pay = (amount: number, date: string) => makeTx({ accountId: 'hdfc', type: 'transfer', transferToAccountId: 'card', amount, date });
    expect(cardBill(card, [buy], '2027-01-15')).toBeNull();
    expect(cardBill(card, [buy], '2027-01-16')).toEqual({
      statementDate: '2027-01-15', billed: 10000, paid: 0, remaining: 10000, dueDate: '2027-02-05', isOverdue: false,
    });
    const later = makeTx({ accountId: 'card', amount: 700, date: '2027-01-20' });
    expect(cardBill(card, [buy, later, pay(2000, '2027-01-25')], '2027-02-06')).toMatchObject({ billed: 10000, paid: 2000, remaining: 8000, isOverdue: true });
    expect(cardBill(card, [buy, pay(12000, '2027-01-25')], '2027-02-06')).toMatchObject({ paid: 10000, remaining: 0, isOverdue: false });
    expect(cardBill({ ...card, statementDay: undefined }, [buy], '2027-02-06')).toBeNull();
  });
  it('estimates interest from the day of the purchase', () => {
    const rated = { ...card, interestRate: 42 };
    const txs = [
      makeTx({ accountId: 'card', amount: 10000, date: '2027-01-05' }),
      makeTx({ accountId: 'card', amount: 700, date: '2027-01-20' }),
      makeTx({ accountId: 'hdfc', type: 'transfer', transferToAccountId: 'card', amount: 2000, date: '2027-02-05' }),
    ];
    const bill = cardBill(rated, txs, '2027-02-05')!;
    expect(interestEstimate(rated, bill, txs, '2027-02-05')).toEqual({ soFar: 356.71, perDay: 9.21 });
    expect(interestEstimate(rated, bill, txs, '2027-02-07')!.soFar).toBe(375.12);
    expect(interestEstimate(card, bill, txs, '2027-02-05')).toBeNull();
  });
  it('prepares a payment from a bank account', () => {
    expect(billPayment(card, 2400, [cash, card, bank])).toMatchObject({ type: 'transfer', amount: 2400, accountId: 'hdfc', transferToAccountId: 'card' });
    expect(billPayment(card, 0, [bank, card])).toBeNull();
    expect(billPayment(card, 10, [cash, card])).toBeNull();
  });
});

describe('card details in the Sheet', () => {
  let google: FakeGoogle;
  beforeEach(() => {
    google = new FakeGoogle();
    vi.stubGlobal('fetch', google.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('syncs without changing the Accounts tab', async () => {
    await syncWithSheet('t', 's', makeDataset({ accounts: [bank, card] }), '₹');
    expect(google.tabs.get('Accounts')![0].slice(0, 14)).toEqual(accountsTab.headers);
    const other = await syncWithSheet('t', 's', makeDataset(), '₹');
    expect(other.merged.accounts.find((a) => a.id === 'card')).toMatchObject({ creditLimit: 10000, statementDay: 15, dueDay: 5 });
  });
  it('carries a removal to other devices', async () => {
    const data = makeDataset({ accounts: [bank, card] });
    await syncWithSheet('t', 's', data, '₹');
    const cleared = { ...data, accounts: [bank, bump(card, { creditLimit: undefined, statementDay: undefined, dueDay: undefined }, NOW)] };
    await syncWithSheet('t', 's', cleared, '₹');
    const other = await syncWithSheet('t', 's', data, '₹');
    expect(other.merged.accounts.find((a) => a.id === 'card')?.creditLimit).toBeUndefined();
  });
  it('survives a rename by an older app version', () => {
    const { creditLimit: _a, statementDay: _b, dueDay: _c, ...old } = { ...card, name: 'Renamed', rev: 4 };
    expect(mergeDatasets(makeDataset({ accounts: [card] }), makeDataset({ accounts: [old] })).accounts[0]).toMatchObject({ name: 'Renamed', creditLimit: 10000 });
  });
});

describe('reconciling', () => {
  it.each([
    [1000, 1250.5, { type: 'income', amount: 250.5 }],
    [1000, 900, { type: 'expense', amount: 100 }],
    [-500, -750, { type: 'expense', amount: 250 }], // a card that owes more
    [-500, 0, { type: 'income', amount: 500 }],
    [0.1 + 0.2, 0.3, null],
    [100, 100, null],
  ])('tracked %d, actual %d', (tracked, actual, expected) => expect(balanceAdjustment(tracked, actual)).toEqual(expected));

  it.each([[bank, 1700], [cash, -20], [card, -333.33]])('brings the balance to the real one without touching the opening balance', (account, actual) => {
    const before = [makeTx({ accountId: account.id, amount: 123.45 })];
    const tracked = computeAccountBalances([account], before).get(account.id)!;
    const tx = adjustmentTransaction(account, tracked, actual, TODAY)!;
    expect(tx).toMatchObject({ categoryId: ADJUSTMENT_CATEGORY.id, notes: `Reconciled on ${TODAY}`, date: TODAY });
    const after = [...before, makeTx(tx)];
    expect(computeAccountBalances([account], after).get(account.id)).toBe(actual);
    expect(computeTotals(after).net).toBeCloseTo(actual - account.openingBalance);
    expect(adjustmentTransaction(account, actual, actual, TODAY)).toBeNull();
  });
});
