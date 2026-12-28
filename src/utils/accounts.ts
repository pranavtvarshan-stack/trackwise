import {
  Account,
  AccountType,
  RecurringTransaction,
  SyncDataset,
  Transaction,
} from '../types';
import { categoryShares, ownAmount } from './shares';
import { extraRevOf, extrasJson, kindOf } from './extras';
import { normalizePaymentMethod, roundMoney } from './formatters';

/**
 * Fixed IDs and timestamps, so every device that migrates the same legacy data
 * produces identical records and the copies merge instead of duplicating.
 */
export const PRIMARY_BANK_ACCOUNT_ID = 'acc_upi_primary';
export const CASH_ACCOUNT_ID = 'acc_cash';
export const LEGACY_TIMESTAMP = '2020-01-01T00:00:00.000Z';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: 'Bank account',
  cash: 'Cash',
  credit_card: 'Credit card',
  wallet: 'Wallet',
};

export const ACCOUNT_TYPE_ICONS: Record<AccountType, string> = {
  bank: 'Landmark',
  cash: 'Banknote',
  credit_card: 'CreditCard',
  wallet: 'Smartphone',
};

export function createDefaultAccounts(): Account[] {
  const base = { openingBalance: 0, createdAt: LEGACY_TIMESTAMP, updatedAt: LEGACY_TIMESTAMP, isDeleted: false, rev: 1 };
  return [
    { ...base, id: PRIMARY_BANK_ACCOUNT_ID, name: 'UPI / Primary Bank', type: 'bank', isDefault: true },
    { ...base, id: CASH_ACCOUNT_ID, name: 'Cash', type: 'cash', isDefault: false },
  ];
}

/** The two-wallet version treated every payment method except Cash as UPI. */
export function accountIdForLegacyPaymentMethod(paymentMethod?: string | null): string {
  return String(paymentMethod ?? '').trim().toLowerCase() === 'cash' ? CASH_ACCOUNT_ID : PRIMARY_BANK_ACCOUNT_ID;
}

type AccountData = Pick<SyncDataset, 'accounts' | 'transactions' | 'recurring'>;

/**
 * Moves pre-accounts data onto the two default accounts. Opening balances stay at 0
 * because the old wallet balances were themselves the sum of the transactions.
 * Records that already have an account are untouched, so it is safe to run on every load.
 */
export function migrateToAccounts<T extends AccountData>(data: T): T {
  const accounts = data.accounts.length > 0 ? data.accounts : createDefaultAccounts();
  const assign = <R extends Transaction | RecurringTransaction>(record: R): R =>
    record.accountId
      ? record
      : { ...record, accountId: accountIdForLegacyPaymentMethod(record.paymentMethod) };
  return {
    ...data,
    accounts,
    transactions: data.transactions.map(assign),
    recurring: data.recurring.map(assign),
  };
}

// ── Which payment methods go with which accounts ─────────────────────────────

/** "Liquid Cash" is spent from a cash account; every other method from any other kind. */
export const isCashMethod = (paymentMethod: string): boolean => normalizePaymentMethod(paymentMethod) === 'Cash';

export const methodFitsAccount = (paymentMethod: string, type: AccountType): boolean =>
  isCashMethod(paymentMethod) === (type === 'cash');

/** The payment method that usually goes with an account. */
export const defaultPaymentMethodFor = (type?: AccountType): string => (type === 'cash' ? 'Cash' : 'UPI');

/** Keeps the payment method if it fits the account, otherwise picks the usual one. */
export function alignPaymentMethod(paymentMethod: string, type?: AccountType): string {
  return type === undefined || methodFitsAccount(paymentMethod, type) ? paymentMethod : defaultPaymentMethodFor(type);
}

/**
 * The account to use after the payment method changes: the current one if it fits, then the
 * default account, then the first bank account, then any that fits. '' if there is none.
 */
export function accountForMethod(accounts: Account[], paymentMethod: string, currentId: string): string {
  const fits = (a: Account) => methodFitsAccount(paymentMethod, a.type);
  if (accounts.some((a) => a.id === currentId && !a.isDeleted && fits(a))) return currentId;
  const options = accounts.filter((a) => isUsableAccount(a) && fits(a));
  const defaultId = getDefaultAccount(accounts)?.id;
  const best = options.find((a) => a.isDefault && a.id === defaultId) ?? options.find((a) => a.type === 'bank') ?? options[0];
  return best?.id ?? '';
}

export const isUsableAccount = (a: Account): boolean => !a.isDeleted && !a.isArchived;

/**
 * The account new transactions go to. Two devices can each pick a default while
 * offline, so the most recent choice wins; without one, the first usable account does.
 */
export function getDefaultAccount(accounts: Account[]): Account | undefined {
  const usable = accounts.filter(isUsableAccount);
  const flagged = usable
    .filter((a) => a.isDefault)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  return flagged[0] ?? usable[0] ?? accounts.find((a) => !a.isDeleted);
}

/** Display order: the default first, archived last, otherwise by name. */
export function sortAccounts(accounts: Account[]): Account[] {
  const defaultId = getDefaultAccount(accounts)?.id;
  const rank = (a: Account) => (a.id === defaultId ? 0 : a.isArchived ? 2 : 1);
  return [...accounts].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/**
 * Points records whose account no longer exists (for example, added on one device while
 * another deleted the account) at the default account, so their money stays in the totals.
 */
export function resolveOrphanAccounts<R extends Transaction | RecurringTransaction>(
  records: R[],
  accounts: Account[]
): R[] {
  const fallback = getDefaultAccount(accounts)?.id;
  if (!fallback) return records;
  const known = new Set(accounts.filter((a) => !a.isDeleted).map((a) => a.id));
  return records.map((r) => {
    const to = 'transferToAccountId' in r ? r.transferToAccountId : undefined;
    const fromOk = known.has(r.accountId);
    // A scheduled transfer without a destination waits until the user chooses one
    const isUnfinished = 'frequency' in r && to === undefined;
    const toOk = r.type !== 'transfer' || isUnfinished || (to !== undefined && known.has(to));
    if (fromOk && toOk) return r;
    return {
      ...r,
      accountId: fromOk ? r.accountId : fallback,
      ...(toOk ? {} : { transferToAccountId: fallback }),
    };
  });
}

export function touchesAccount(tx: Transaction, accountId: string): boolean {
  return tx.accountId === accountId || (tx.type === 'transfer' && tx.transferToAccountId === accountId);
}

export function filterByAccount(transactions: Transaction[], accountId: string): Transaction[] {
  return accountId === 'all' ? transactions : transactions.filter((tx) => touchesAccount(tx, accountId));
}

/**
 * Change this transaction makes to a balance: of one account, or of everything
 * combined ('all'), where a transfer is always 0.
 */
export function balanceEffect(tx: Transaction, accountId: string): number {
  if (tx.isDeleted) return 0;
  if (tx.type === 'transfer') {
    if (accountId === 'all') return 0;
    return (tx.transferToAccountId === accountId ? tx.amount : 0) - (tx.accountId === accountId ? tx.amount : 0);
  }
  if (accountId !== 'all' && tx.accountId !== accountId) return 0;
  return tx.type === 'income' ? tx.amount : -tx.amount;
}

/** Opening balance + income - expenses ± transfers, for every account that is not deleted. */
export function computeAccountBalances(accounts: Account[], transactions: Transaction[]): Map<string, number> {
  const balances = new Map<string, number>();
  for (const a of accounts) if (!a.isDeleted) balances.set(a.id, a.openingBalance);
  const add = (id: string | undefined, delta: number) => {
    if (id !== undefined && balances.has(id)) balances.set(id, balances.get(id)! + delta);
  };
  for (const tx of resolveOrphanAccounts(transactions, accounts)) {
    if (tx.isDeleted) continue;
    if (tx.type === 'transfer') {
      add(tx.accountId, -tx.amount);
      add(tx.transferToAccountId, tx.amount);
    } else {
      add(tx.accountId, tx.type === 'income' ? tx.amount : -tx.amount);
    }
  }
  for (const [id, value] of balances) balances.set(id, roundMoney(value));
  return balances;
}

export function sumBalances(balances: Map<string, number>): number {
  let total = 0;
  for (const value of balances.values()) total += value;
  return roundMoney(total);
}

/**
 * Income and expense totals for dashboards and reports, using the user's own share. Transfers are
 * never counted. With a category, only the parts in that category are.
 */
export function computeTotals(transactions: Transaction[], categoryId = 'all'): { income: number; expense: number; net: number } {
  let income = 0;
  let expense = 0;
  for (const tx of transactions) {
    if (tx.isDeleted) continue;
    const amount =
      categoryId === 'all'
        ? ownAmount(tx)
        : categoryShares(tx).reduce((sum, part) => sum + (part.categoryId === categoryId ? part.amount : 0), 0);
    if (tx.type === 'income') income += amount;
    else if (tx.type === 'expense') expense += amount;
  }
  return { income: roundMoney(income), expense: roundMoney(expense), net: roundMoney(income - expense) };
}

/** Applies changes to one record and marks it as the newest version. */
export const bump = <R extends { rev?: number }>(record: R, changes: Partial<R>, now: string): R => {
  const next = {
    ...record,
    ...changes,
    rev: (record.rev || 1) + 1,
    updatedAt: now,
    syncStatus: 'pending' as const,
  };
  if (kindOf(record) === null || extrasJson(next) === extrasJson(record)) return next;
  return { ...next, extraRev: extraRevOf(record) + 1 };
};

export function setDefaultAccount(accounts: Account[], id: string, now: string): Account[] {
  return accounts.map((a) =>
    a.isDeleted || a.isDefault === (a.id === id) ? a : bump(a, { isDefault: a.id === id }, now)
  );
}

/**
 * Deletes an account and moves everything it held to `targetId`. The opening balance
 * moves too, and transfers between the two accounts are removed because they would
 * become transfers to itself. The combined total does not change.
 */
export function deleteAccountAndReassign<T extends AccountData>(
  data: T,
  id: string,
  targetId: string,
  now: string
): T {
  const source = data.accounts.find((a) => a.id === id && !a.isDeleted);
  const target = data.accounts.find((a) => a.id === targetId && isUsableAccount(a));
  if (!source || !target || id === targetId) return data;

  const move = (accountId: string) => (accountId === id ? targetId : accountId);
  const moved = (paymentMethod: string) => ({
    accountId: targetId,
    paymentMethod: alignPaymentMethod(paymentMethod, target.type),
  });
  return {
    ...data,
    accounts: data.accounts.map((a) => {
      if (a.id === id) return bump(a, { isDeleted: true, isDefault: false }, now);
      if (a.id === targetId && (source.openingBalance !== 0 || source.isDefault)) {
        return bump(
          a,
          {
            openingBalance: roundMoney(a.openingBalance + source.openingBalance),
            isDefault: a.isDefault || source.isDefault,
          },
          now
        );
      }
      return a;
    }),
    transactions: data.transactions.map((tx) => {
      if (tx.isDeleted || !touchesAccount(tx, id)) return tx;
      if (tx.type !== 'transfer') return bump(tx, moved(tx.paymentMethod), now);
      const from = move(tx.accountId);
      const to = move(tx.transferToAccountId ?? targetId);
      // Money set aside for a goal may stay in one account, so that one is kept
      return from === to && !tx.goalId
        ? bump(tx, { isDeleted: true }, now)
        : bump(tx, { accountId: from, transferToAccountId: to }, now);
    }),
    recurring: data.recurring.map((r) => {
      const isTransfer = r.type === 'transfer';
      if (r.isDeleted || (r.accountId !== id && !(isTransfer && r.transferToAccountId === id))) return r;
      if (!isTransfer) return bump(r, moved(r.paymentMethod), now);
      const from = move(r.accountId);
      const to = move(r.transferToAccountId ?? targetId);
      return from === to
        ? bump(r, { isDeleted: true }, now)
        : bump(r, { accountId: from, transferToAccountId: to }, now);
    }),
  };
}

/**
 * Moves the chosen income and expenses to another account. Transfers are left alone,
 * because either of their two sides could be the one that is wrong.
 */
export function moveTransactions(
  transactions: Transaction[],
  ids: ReadonlySet<string>,
  target: Account,
  now: string
): Transaction[] {
  if (!isUsableAccount(target)) return transactions;
  return transactions.map((tx) =>
    !ids.has(tx.id) || tx.isDeleted || tx.type === 'transfer' || tx.accountId === target.id
      ? tx
      : bump(tx, { accountId: target.id, paymentMethod: alignPaymentMethod(tx.paymentMethod, target.type) }, now)
  );
}

/** Sets every opening balance to 0. With the transactions gone too, every account then shows 0. */
export function resetOpeningBalances(accounts: Account[], now: string): Account[] {
  return accounts.map((a) => (a.isDeleted || a.openingBalance === 0 ? a : bump(a, { openingBalance: 0 }, now)));
}

export interface AccountActivity {
  income: number;
  expense: number;
  transferIn: number;
  transferOut: number;
}

export const NO_ACTIVITY: AccountActivity = { income: 0, expense: 0, transferIn: 0, transferOut: 0 };

/** What moved through each account, keeping transfers apart from income and expenses. */
export function computeAccountActivity(transactions: Transaction[]): Map<string, AccountActivity> {
  const activity = new Map<string, AccountActivity>();
  const add = (id: string, field: keyof AccountActivity, amount: number) => {
    const current = activity.get(id) ?? NO_ACTIVITY;
    activity.set(id, { ...current, [field]: roundMoney(current[field] + amount) });
  };
  for (const tx of transactions) {
    if (tx.isDeleted) continue;
    if (tx.type === 'transfer') {
      if (tx.accountId === tx.transferToAccountId) continue; // set aside for a goal; nothing moved
      add(tx.accountId, 'transferOut', tx.amount);
      if (tx.transferToAccountId) add(tx.transferToAccountId, 'transferIn', tx.amount);
    } else {
      add(tx.accountId, tx.type, ownAmount(tx));
    }
  }
  return activity;
}
