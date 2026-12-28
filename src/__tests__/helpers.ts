import { Account, SyncDataset, Transaction } from '../types';
import { DEFAULT_CATEGORIES, DEFAULT_PAYMENT_METHODS } from '../constants/defaults';
import { normalizeDataset } from '../utils/idbStorage';

export const NOW = '2026-12-20T10:00:00.000Z';

let counter = 0;
export function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: `t${++counter}`,
    title: 'Groceries',
    amount: 100,
    type: 'expense',
    categoryId: 'cat_groceries',
    date: '2026-12-05',
    accountId: 'hdfc',
    paymentMethod: 'UPI',
    tags: [],
    createdAt: NOW,
    updatedAt: NOW,
    rev: 1,
    isDeleted: false,
    ...overrides,
  };
}

export function makeAccount(id: string, overrides: Partial<Account> = {}): Account {
  return {
    id,
    name: id.toUpperCase(),
    type: 'bank',
    openingBalance: 0,
    isDefault: false,
    createdAt: NOW,
    updatedAt: NOW,
    rev: 1,
    isDeleted: false,
    ...overrides,
  };
}

/** A complete, normalised dataset. Without `accounts`, it gets the two migrated defaults. */
export function makeDataset(overrides: Partial<SyncDataset> = {}): SyncDataset {
  return normalizeDataset({
    transactions: [],
    budgets: [],
    recurring: [],
    accounts: [],
    categories: DEFAULT_CATEGORIES,
    paymentMethods: DEFAULT_PAYMENT_METHODS,
    rules: [],
    goals: [],
    ...overrides,
  });
}
