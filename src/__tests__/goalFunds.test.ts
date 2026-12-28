import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecurringTransaction, SavingsGoal, Transaction } from '../types';
import { computeAccountBalances, computeTotals, deleteAccountAndReassign } from '../utils/accounts';
import { billShortages } from '../utils/billForecast';
import { fundsWarning, fundsWarnings, payersFor, planTransfers } from '../utils/funds';
import { openLoans } from '../utils/loans';
import { goalBalances, goalFlow, goalTransfer, reservedByAccount } from '../utils/goals';
import { syncWithSheet } from '../services/googleSheetsService';
import { FakeGoogle } from './fakeGoogle';
import { makeAccount, makeDataset, makeTx, NOW } from './helpers';

const TODAY = '2026-12-20';
const goal = (o: Partial<SavingsGoal> = {}): SavingsGoal => ({
  id: 'g1', name: 'Trip', targetAmount: 10000, currentAmount: 0, createdAt: NOW, updatedAt: NOW, rev: 1, isDeleted: false, ...o,
});
const move = (from: string, to: string, amount: number, isOut = false): Transaction =>
  makeTx(goalTransfer(goal(), { amount, date: TODAY, from, to, paymentMethod: 'UPI', isOut }));
const accounts = [
  makeAccount('hdfc', { openingBalance: 5000, isDefault: true }),
  makeAccount('sbi', { openingBalance: 1000 }),
  makeAccount('card', { type: 'credit_card', creditLimit: 2000 }),
];
const held = (txs: Transaction[], g = goal()) => goalBalances([g], txs).get('g1')!;

describe('money in goals', () => {
  it('moves money between accounts without changing totals', () => {
    const txs = [move('hdfc', 'sbi', 2000)];
    const balances = computeAccountBalances(accounts, txs);
    expect([balances.get('hdfc'), balances.get('sbi')]).toEqual([3000, 3000]);
    expect(computeTotals(txs)).toEqual({ income: 0, expense: 0, net: 0 });
    expect([...held(txs).byAccount]).toEqual([['sbi', 2000]]);
  });
  it('only sets money apart within one account', () => {
    const txs = [move('hdfc', 'hdfc', 2000)];
    expect(computeAccountBalances(accounts, txs).get('hdfc')).toBe(5000);
    expect(reservedByAccount(goalBalances([goal()], txs)).get('hdfc')).toBe(2000);
  });
  it('counts a purchase from the goal once and lowers what is saved', () => {
    const txs = [move('hdfc', 'hdfc', 2000), makeTx({ goalId: 'g1', amount: 500 })];
    expect(held(txs)).toMatchObject({ saved: 1500, spent: 500 });
    expect(computeTotals(txs).expense).toBe(500);
  });
  it('takes only my share of a shared purchase, and never more than there is', () => {
    const shared = makeTx({ goalId: 'g1', amount: 900, owed: [{ id: 'o', person: 'Asha', amount: 600 }] });
    expect(held([move('hdfc', 'hdfc', 2000), shared])).toMatchObject({ saved: 1700, spent: 300 });
    expect(held([move('hdfc', 'hdfc', 100), makeTx({ goalId: 'g1', amount: 500 })])).toMatchObject({ saved: 0, spent: 100 });
  });
  it('takes money out, and corrects itself when an entry is deleted', () => {
    const [put, take] = [move('hdfc', 'sbi', 2000), move('sbi', 'hdfc', 500, true)];
    expect(held([put, take]).saved).toBe(1500);
    expect(held([put]).saved).toBe(2000);
    expect(held([{ ...put, isDeleted: true }]).saved).toBe(0);
    expect(goalFlow(goalBalances([goal()], [put, take]), [put, take])).toEqual({ added: 1500, paid: 0 });
    expect(goalFlow(goalBalances([], [put, take]), [put, take])).toEqual({ added: 0, paid: 0 });
  });
  it('reports what a period added and paid, counting only what the goal had', () => {
    const [put, buy] = [move('hdfc', 'hdfc', 1000), makeTx({ goalId: 'g1', amount: 1200 })];
    const balances = goalBalances([goal()], [put, buy]);
    expect(goalFlow(balances, [put, buy])).toEqual({ added: 1000, paid: 1000 });
    expect(goalFlow(balances, [buy])).toEqual({ added: 0, paid: 1000 });
  });
  it('keeps a starting amount in its account, or waits to be told which', () => {
    expect([...held([], goal({ currentAmount: 2456 })).byAccount]).toEqual([['', 2456]]);
    expect(reservedByAccount(goalBalances([goal({ currentAmount: 2456 })], [])).size).toBe(0);
    expect(reservedByAccount(goalBalances([goal({ currentAmount: 2456, linkedAccountId: 'sbi' })], [])).get('sbi')).toBe(2456);
  });
  it('frees the money when the goal is deleted', () => {
    expect(reservedByAccount(goalBalances([], [move('hdfc', 'sbi', 2000)])).size).toBe(0);
  });
  it('follows its account when that account is deleted', () => {
    const data = makeDataset({ accounts, goals: [goal()], transactions: [move('hdfc', 'sbi', 2000)] });
    const after = deleteAccountAndReassign(data, 'sbi', 'hdfc', NOW);
    expect(reservedByAccount(goalBalances(after.goals, after.transactions)).get('hdfc')).toBe(2000);
    expect(computeAccountBalances(after.accounts, after.transactions).get('hdfc')).toBe(6000);
  });
});

describe('funds warnings', () => {
  const warn = (tx: Transaction, before: Transaction[] = []) =>
    fundsWarning({ accounts, goals: [goal()], transactions: before }, [tx, ...before], tx.accountId);
  it('warns below zero, over a card limit and when using goal money', () => {
    expect(warn(makeTx({ amount: 5800 }))).toMatchObject({ kind: 'short', amount: 800, available: 5000 });
    expect(warn(makeTx({ amount: 5000 }))).toBeNull();
    expect(warn(makeTx({ accountId: 'card', amount: 1500 }))).toBeNull();
    expect(warn(makeTx({ accountId: 'card', amount: 2300 }))).toMatchObject({ kind: 'limit', amount: 300 });
    expect(warn(makeTx({ amount: 3500 }), [move('hdfc', 'hdfc', 2000)])).toMatchObject({ kind: 'reserved', amount: 500 });
  });
  it('is quiet when the goal itself pays, or when nothing gets worse', () => {
    expect(warn(makeTx({ amount: 2000, goalId: 'g1' }), [move('hdfc', 'hdfc', 2000), makeTx({ amount: 3000 })])).toBeNull();
    expect(warn(makeTx({ type: 'income', amount: 10 }), [makeTx({ amount: 6000 })])).toBeNull();
  });
  it('warns when more is set apart than is free', () => {
    expect(warn(move('hdfc', 'hdfc', 6000))).toMatchObject({ kind: 'reserved', amount: 1000, available: 5000 });
  });
});

describe('finding the missing money', () => {
  const money = { accounts: [...accounts, makeAccount('cash', { type: 'cash', openingBalance: 200 })], goals: [goal()], transactions: [move('sbi', 'sbi', 300)] };
  it('combines accounts, without goal money or cards', () => {
    const payers = payersFor('hdfc', money);
    expect(payers.map((p) => [p.account.id, p.free])).toEqual([['sbi', 700], ['cash', 200]]);
    expect(planTransfers(payers, 800)!.map((p) => [p.account.id, p.amount])).toEqual([['sbi', 700], ['cash', 100]]);
    expect(planTransfers(payers, 901)).toBeNull();
  });
  it('holds back what a payer is about to spend itself', () => {
    const next = [makeTx({ accountId: 'sbi', amount: 600 }), ...money.transactions];
    expect(payersFor('hdfc', money, next).map((p) => p.free)).toEqual([200, 100]);
  });
  it('catches income that is deleted or moved away', () => {
    const [salary, rent] = [makeTx({ type: 'income', amount: 4000 }), makeTx({ amount: 8000 })];
    const before = { ...money, transactions: [salary, rent] };
    expect(fundsWarnings(before, [{ ...salary, isDeleted: true }, rent])).toMatchObject([{ accountId: 'hdfc', kind: 'short', amount: 3000 }]);
    expect(fundsWarnings(before, [salary, { ...rent, accountId: 'sbi' }])).toMatchObject([{ accountId: 'sbi', amount: 7000 }]);
  });
  it('lets an account below zero be corrected, but not made worse', () => {
    const before = { ...money, transactions: [makeTx({ amount: 5454 })] };
    expect(fundsWarnings(before, [makeTx({ type: 'income', amount: 100 }), ...before.transactions])).toEqual([]);
    expect(fundsWarnings(before, [makeTx({ amount: 1 }), ...before.transactions])).toMatchObject([{ amount: 455 }]);
  });
  it('lets extra money on a card be spent on top of its limit', () => {
    const topUp = makeTx({ type: 'transfer', transferToAccountId: 'card', amount: 500 });
    const spend = (amount: number) => fundsWarnings({ ...money, transactions: [topUp] }, [makeTx({ accountId: 'card', amount }), topUp]);
    expect(spend(2500)).toEqual([]);
    expect(spend(2501)).toMatchObject([{ kind: 'limit', amount: 1 }]);
  });
});

describe('borrowed money', () => {
  const borrow = makeTx({ type: 'income', amount: 400, loan: 'Ravi' });
  const repay = makeTx({ amount: 150, loan: 'ravi ' });
  it('changes the balance but is never income or spending', () => {
    expect(computeAccountBalances(accounts, [borrow, repay]).get('hdfc')).toBe(5250);
    expect(computeTotals([borrow, repay])).toEqual({ income: 0, expense: 0, net: 0 });
  });
  it('adds up per person and closes when repaid', () => {
    expect(openLoans([borrow, repay])).toEqual([{ person: 'Ravi', borrowed: 400, repaid: 150, remaining: 250 }]);
    expect(openLoans([borrow, makeTx({ amount: 400, loan: 'Ravi' })])).toEqual([]);
    expect(openLoans([{ ...borrow, isDeleted: true }])).toEqual([]);
  });
});

describe('bills in the next 30 days', () => {
  const rec = (o: Partial<RecurringTransaction>): RecurringTransaction => ({
    id: 'r', title: 'Rent', amount: 6000, type: 'expense', categoryId: 'cat_housing', accountId: 'hdfc', paymentMethod: 'UPI',
    frequency: 'monthly', nextDueDate: '2027-01-05', startDate: '2026-01-05', active: true, updatedAt: NOW, rev: 1, isDeleted: false, ...o,
  });
  const check = (items: RecurringTransaction[], reserved = new Map<string, number>(), sbi = 9000) =>
    billShortages(accounts, new Map([['hdfc', 5000], ['sbi', sbi], ['card', 0]]), reserved, items, TODAY);
  it('names the first bill that cannot be paid, and who can help', () => {
    expect(check([rec({}), rec({ id: 'n', title: 'Net', amount: 500, nextDueDate: '2027-01-10' })])).toEqual([
      {
        accountId: 'hdfc', title: 'Rent', date: '2027-01-05', others: 0, shortBy: 1000, reserved: 0, countsIncome: false, payFromId: 'sbi',
        later: [{ title: 'Net', date: '2027-01-10' }], totalShort: 1500, canPayAll: true,
      },
    ]);
    expect(check([rec({}), rec({ id: 'n', title: 'Net' })])[0]).toMatchObject({ others: 1, shortBy: 7000, later: [], totalShort: 7000 });
    expect(check([rec({}), rec({ id: 'n', amount: 500, nextDueDate: '2027-01-10' })], undefined, 1200)[0]).toMatchObject({ payFromId: 'sbi', canPayAll: false });
    expect(check([rec({})], undefined, 200)[0].payFromId).toBeUndefined();
  });
  it('leaves out goal money, paused bills and bills further ahead', () => {
    expect(check([rec({ amount: 4000 })], new Map([['hdfc', 2000]]))[0]).toMatchObject({ shortBy: 1000, reserved: 2000 });
    expect(check([rec({ active: false }), rec({ nextDueDate: '2027-01-20' })])).toEqual([]);
  });
  it('counts income only when it comes first', () => {
    const pay = (nextDueDate: string) => rec({ id: 'p', title: 'Pay', type: 'income', amount: 9000, nextDueDate });
    expect(check([rec({}), pay('2027-01-05')])).toEqual([]);
    expect(check([rec({}), pay('2027-01-06')])).toHaveLength(1);
    expect(check([rec({ amount: 15000 }), pay('2027-01-01')])[0]).toMatchObject({ shortBy: 1000, countsIncome: true });
  });
  it('counts every overdue cycle', () => {
    expect(check([rec({ amount: 2000, nextDueDate: '2026-10-20' })])[0]).toMatchObject({ date: TODAY, shortBy: 1000 });
  });
});

describe('syncing goal money and skips', () => {
  let google: FakeGoogle;
  beforeEach(() => {
    google = new FakeGoogle();
    vi.stubGlobal('fetch', google.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());
  it('reaches another device unchanged', async () => {
    const skip = { from: '2026-12-01', to: '2027-02-01', cycles: 2 };
    const local = makeDataset({
      accounts,
      goals: [goal()],
      transactions: [move('hdfc', 'hdfc', 2000), move('hdfc', 'sbi', 300), move('sbi', 'hdfc', 100, true), makeTx({ goalId: 'g1', amount: 50 }), makeTx({ type: 'income', amount: 5, loan: 'Ravi' })],
      recurring: [{ id: 'r', title: 'Rent', amount: 1, type: 'expense', categoryId: 'cat_housing', accountId: 'hdfc', paymentMethod: 'UPI', frequency: 'monthly', nextDueDate: '2027-02-01', startDate: '2026-01-01', active: true, updatedAt: NOW, rev: 1, isDeleted: false, skip }],
    });
    const first = await syncWithSheet('t', 's', local, '₹');
    expect(first.warnings).toEqual([]);
    const other = await syncWithSheet('t', 's', makeDataset(), '₹');
    expect(other.warnings).toEqual([]);
    expect(held(other.merged.transactions)).toMatchObject({ saved: 2150, spent: 50 });
    expect(openLoans(other.merged.transactions)[0]).toMatchObject({ person: 'Ravi', remaining: 5 });
    expect(other.merged.recurring[0].skip).toEqual(skip);
    expect((await syncWithSheet('t', 's', other.merged, '₹')).changed).toBe(false);
  });
});
