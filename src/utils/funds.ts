import { Account, SavingsGoal, Transaction } from '../types';
import { computeAccountBalances, isUsableAccount } from './accounts';
import { roundMoney } from './formatters';
import { goalBalances, reservedByAccount } from './goals';

/** Only a credit card is meant to go below zero. */
export const isOverdrawn = (account: Account, balance: number): boolean => account.type !== 'credit_card' && balance < 0;

export type FundsKind = 'short' | 'reserved' | 'limit';

export interface FundsWarning {
  accountId: string;
  accountName: string;
  /** short: below zero. reserved: uses money set aside for goals. limit: over the card's limit. */
  kind: FundsKind;
  /** How far over. */
  amount: number;
  /** What was free to spend before this. */
  available: number;
}

export interface Money {
  accounts: Account[];
  goals: SavingsGoal[];
  transactions: Transaction[];
}

function readFunds({ accounts, goals, transactions }: Money): Map<string, { balance: number; free: number }> {
  const reserved = reservedByAccount(goalBalances(goals, transactions));
  return new Map(
    [...computeAccountBalances(accounts, transactions)].map(([id, balance]) => [
      id,
      { balance, free: roundMoney(balance - (reserved.get(id) ?? 0)) },
    ])
  );
}

/**
 * What a change would leave short, comparing every account before and after it. A change that does not
 * make an account worse is always fine, so an account that is already below zero can still be corrected.
 */
export function fundsWarnings(before: Money, next: Transaction[]): FundsWarning[] {
  const [was, will] = [readFunds(before), readFunds({ ...before, transactions: next })];
  return before.accounts.flatMap((account): FundsWarning[] => {
    const [a, b] = [was.get(account.id), will.get(account.id)];
    if (!a || !b) return [];
    const base = { accountId: account.id, accountName: account.name, available: Math.max(0, a.free) };
    if (account.type === 'credit_card') {
      const over = account.creditLimit ? roundMoney(-b.balance - account.creditLimit) : 0;
      return over > 0 && b.balance < a.balance ? [{ ...base, kind: 'limit', amount: over }] : [];
    }
    if (b.balance < 0 && b.balance < a.balance) return [{ ...base, kind: 'short', amount: -b.balance }];
    if (b.free < 0 && b.free < a.free) {
      return [{ ...base, kind: 'reserved', amount: roundMoney(-b.free - Math.max(0, -a.free)) }];
    }
    return [];
  });
}

export const fundsWarning = (before: Money, next: Transaction[], accountId: string): FundsWarning | null =>
  fundsWarnings(before, next).find((w) => w.accountId === accountId) ?? null;

export interface Payer {
  account: Account;
  free: number;
}

/** Accounts that can give money to another one, most first. `next` holds back what is about to be spent from them. */
export function payersFor(accountId: string, money: Money, next: Transaction[] = money.transactions): Payer[] {
  const [now, then] = [readFunds(money), readFunds({ ...money, transactions: next })];
  return money.accounts
    .filter((a) => a.id !== accountId && isUsableAccount(a) && a.type !== 'credit_card')
    .map((account) => ({ account, free: Math.min(now.get(account.id)?.free ?? 0, then.get(account.id)?.free ?? 0) }))
    .filter((p) => p.free > 0)
    .sort((a, b) => b.free - a.free);
}

/** Takes the amount from as few accounts as possible. Null if they do not have that much together. */
export function planTransfers(payers: Payer[], amount: number): { account: Account; amount: number }[] | null {
  const plan: { account: Account; amount: number }[] = [];
  let left = amount;
  for (const { account, free } of payers) {
    if (left <= 0) break;
    const part = Math.min(left, free);
    plan.push({ account, amount: part });
    left = roundMoney(left - part);
  }
  return left > 0 ? null : plan;
}
