import { describe, expect, it } from 'vitest';
import {
  balanceEffect,
  CASH_ACCOUNT_ID,
  computeAccountActivity,
  computeAccountBalances,
  computeTotals,
  createDefaultAccounts,
  deleteAccountAndReassign,
  filterByAccount,
  getDefaultAccount,
  migrateToAccounts,
  PRIMARY_BANK_ACCOUNT_ID,
  setDefaultAccount,
  sumBalances,
} from '../utils/accounts';
import { Account, Transaction } from '../types';
import { makeAccount, makeTx, NOW } from './helpers';

const transfer = (from: string, to: string, amount: number) =>
  makeTx({ type: 'transfer', accountId: from, transferToAccountId: to, amount, categoryId: '' });

describe('account balances', () => {
  const accounts = [
    makeAccount('hdfc', { openingBalance: 1000, isDefault: true }),
    makeAccount('cash', { type: 'cash', openingBalance: 50 }),
    makeAccount('card', { type: 'credit_card', openingBalance: -200 }),
  ];
  const transactions = [
    makeTx({ type: 'income', amount: 5000.1 }),
    makeTx({ amount: 1200.3 }),
    makeTx({ accountId: 'cash', amount: 30 }),
    transfer('hdfc', 'cash', 500),
    transfer('hdfc', 'card', 200),
    makeTx({ amount: 999, isDeleted: true }),
  ];

  it('is opening balance + income - expenses ± transfers', () => {
    const balances = computeAccountBalances(accounts, transactions);
    expect(balances.get('hdfc')).toBe(4099.8);
    expect(balances.get('cash')).toBe(520);
    expect(balances.get('card')).toBe(0);
  });

  it('transfers never change the combined total', () => {
    const withTransfers = sumBalances(computeAccountBalances(accounts, transactions));
    const without = sumBalances(computeAccountBalances(accounts, transactions.filter((t) => t.type !== 'transfer')));
    expect(withTransfers).toBe(4619.8);
    expect(withTransfers).toBe(without);
  });

  it('does not accumulate floating-point error', () => {
    const many = Array.from({ length: 1000 }, () => makeTx({ type: 'income', amount: 0.1 }));
    expect(computeAccountBalances([makeAccount('hdfc')], many).get('hdfc')).toBe(100);
  });

  it('counts money on an account deleted elsewhere under the default account', () => {
    const balances = computeAccountBalances(
      [accounts[0], makeAccount('gone', { isDeleted: true })],
      [makeTx({ accountId: 'gone', type: 'income', amount: 70 })]
    );
    expect(balances.get('hdfc')).toBe(1070);
  });
});

describe('self-transfers in reports', () => {
  const list = [
    makeTx({ type: 'income', amount: 1000 }),
    makeTx({ amount: 400 }),
    transfer('hdfc', 'cash', 300),
  ];

  it('are excluded from income and expense totals', () => {
    expect(computeTotals(list)).toEqual({ income: 1000, expense: 400, net: 600 });
  });

  it('are excluded from totals when looking at either account', () => {
    expect(computeTotals(filterByAccount(list, 'cash'))).toEqual({ income: 0, expense: 0, net: 0 });
    expect(filterByAccount(list, 'cash')).toHaveLength(1);
  });

  it('move the balance of each side and leave the total alone', () => {
    expect(balanceEffect(list[2], 'hdfc')).toBe(-300);
    expect(balanceEffect(list[2], 'cash')).toBe(300);
    expect(balanceEffect(list[2], 'all')).toBe(0);
  });
});

describe('legacy UPI / Cash migration', () => {
  const legacy = (id: string, paymentMethod: string, type: 'income' | 'expense', amount: number) => {
    const { accountId: _unused, ...rest } = makeTx({ id, paymentMethod, type, amount });
    return rest as Transaction;
  };
  const transactions = [
    legacy('a', 'UPI', 'income', 1000),
    legacy('b', 'upi', 'expense', 250.5),
    legacy('c', 'Cash', 'expense', 40),
    legacy('d', 'cash', 'income', 100),
    legacy('e', 'credit_card', 'expense', 9.5),
  ];
  const result = migrateToAccounts({ accounts: [] as Account[], transactions, recurring: [] });

  it('creates the two default accounts', () => {
    expect(result.accounts.map((a) => [a.name, a.type, a.isDefault])).toEqual([
      ['UPI / Primary Bank', 'bank', true],
      ['Cash', 'cash', false],
    ]);
  });

  it('keeps every transaction and both wallet balances', () => {
    expect(result.transactions).toHaveLength(5);
    const balances = computeAccountBalances(result.accounts, result.transactions);
    expect(balances.get(PRIMARY_BANK_ACCOUNT_ID)).toBe(740);
    expect(balances.get(CASH_ACCOUNT_ID)).toBe(60);
  });

  it('gives identical results on every device and when run twice', () => {
    expect(createDefaultAccounts()).toEqual(createDefaultAccounts());
    expect(migrateToAccounts(result)).toEqual(result);
  });

  it('leaves existing accounts and assignments alone', () => {
    const accounts = [makeAccount('hdfc')];
    const again = migrateToAccounts({ accounts, transactions: [makeTx()], recurring: [] });
    expect(again.accounts).toBe(accounts);
    expect(again.transactions[0].accountId).toBe('hdfc');
  });
});

describe('managing accounts', () => {
  const data = {
    accounts: [
      makeAccount('hdfc', { openingBalance: 100, isDefault: true }),
      makeAccount('sbi', { openingBalance: 20 }),
      makeAccount('cash'),
    ],
    transactions: [
      makeTx({ type: 'income', amount: 500 }),
      transfer('hdfc', 'sbi', 50),
      transfer('cash', 'hdfc', 10),
    ],
    recurring: [],
  };
  const total = (d: typeof data) => sumBalances(computeAccountBalances(d.accounts, d.transactions));

  it('deleting moves everything and keeps the combined total', () => {
    const next = deleteAccountAndReassign(data, 'hdfc', 'sbi', NOW);
    expect(total(next)).toBe(total(data));
    expect(next.transactions[0].accountId).toBe('sbi');
    expect(next.transactions[1].isDeleted).toBe(true); // would be sbi → sbi
    expect(next.transactions[2].transferToAccountId).toBe('sbi');
    expect(getDefaultAccount(next.accounts)?.id).toBe('sbi');
  });

  it('refuses to reassign to itself, a missing account or an archived one', () => {
    expect(deleteAccountAndReassign(data, 'hdfc', 'hdfc', NOW)).toBe(data);
    expect(deleteAccountAndReassign(data, 'hdfc', 'nope', NOW)).toBe(data);
    const archived = { ...data, accounts: data.accounts.map((a) => (a.id === 'sbi' ? { ...a, isArchived: true } : a)) };
    expect(deleteAccountAndReassign(archived, 'hdfc', 'sbi', NOW)).toBe(archived);
  });

  it('keeps one default account', () => {
    const next = setDefaultAccount(data.accounts, 'cash', NOW);
    expect(next.filter((a) => a.isDefault).map((a) => a.id)).toEqual(['cash']);
  });
});

describe('computeAccountActivity', () => {
  it('keeps transfers apart from income and expenses for each account', () => {
    const activity = computeAccountActivity([
      makeTx({ type: 'income', accountId: 'bank', amount: 100 }),
      makeTx({ type: 'expense', accountId: 'bank', amount: 30 }),
      makeTx({ type: 'transfer', accountId: 'bank', transferToAccountId: 'cash', amount: 50 }),
      makeTx({ type: 'expense', accountId: 'cash', amount: 5, isDeleted: true }),
    ]);
    expect(activity.get('bank')).toEqual({ income: 100, expense: 30, transferIn: 0, transferOut: 50 });
    expect(activity.get('cash')).toEqual({ income: 0, expense: 0, transferIn: 50, transferOut: 0 });
  });
});
