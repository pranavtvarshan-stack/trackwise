import { OwedShare, SplitPart, Transaction } from '../types';
import { roundMoney } from './formatters';

/*
 * What a transaction really cost or earned the user, and which categories that belongs to. Account
 * balances always use the full amount; every income, spending and budget figure uses these.
 */

const total = (items: { amount: number }[]): number => roundMoney(items.reduce((sum, i) => sum + i.amount, 0));

/** The category split, if it adds up. An older app version can change the amount without knowing about it. */
export function validSplits(tx: Pick<Transaction, 'type' | 'amount' | 'splits'>): SplitPart[] | null {
  if (tx.type === 'transfer' || !tx.splits || tx.splits.length < 2) return null;
  return total(tx.splits) === roundMoney(tx.amount) ? tx.splits : null;
}

export const owedTotal = (tx: Transaction): number => (tx.type === 'expense' ? total(tx.owed ?? []) : 0);

/** The user's own part of an expense, or money that is really income. Transfers, paybacks and loans are 0. */
export function ownAmount(tx: Transaction): number {
  if (tx.type === 'transfer' || tx.loan || (tx.type === 'income' && tx.settles)) return 0;
  return tx.type === 'income' || !tx.owed ? tx.amount : Math.max(0, roundMoney(tx.amount - owedTotal(tx)));
}

/** The user's own amount per category. What others owe is taken off each category in proportion. */
export function categoryShares(tx: Transaction): SplitPart[] {
  if (tx.type === 'transfer') return [];
  const own = ownAmount(tx);
  const splits = validSplits(tx);
  if (!splits) return [{ categoryId: tx.categoryId, amount: own }];
  if (own === tx.amount) return splits;
  let left = own;
  return splits.map((part, i) => {
    // The last part takes the rounding, so the parts always add up
    const amount = i === splits.length - 1 ? left : Math.min(left, roundMoney((part.amount / tx.amount) * own));
    left = roundMoney(left - amount);
    return { categoryId: part.categoryId, amount };
  });
}

export const inCategory = (tx: Transaction, categoryId: string): boolean =>
  categoryShares(tx).some((part) => part.categoryId === categoryId);

/** The user's own spending per category. */
export function spendByCategory(transactions: Transaction[]): Map<string, number> {
  const spends = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.isDeleted || tx.type !== 'expense') continue;
    for (const { categoryId, amount } of categoryShares(tx)) {
      spends.set(categoryId, roundMoney((spends.get(categoryId) ?? 0) + amount));
    }
  }
  return spends;
}

// ── Money owed by friends ────────────────────────────────────────────────────

export interface Settlement {
  tx: Transaction;
  share: OwedShare;
  paid: number;
  remaining: number;
}

const isPayback = (tx: Transaction): boolean => !tx.isDeleted && tx.type === 'income' && Boolean(tx.settles);

/** Everything others owe or have paid back, newest first. Works from the paybacks, so undoing one reopens it. */
export function settlements(transactions: Transaction[]): Settlement[] {
  const paid = new Map<string, number>();
  for (const tx of transactions) {
    if (isPayback(tx)) paid.set(tx.settles!, roundMoney((paid.get(tx.settles!) ?? 0) + tx.amount));
  }
  return transactions
    .filter((tx) => !tx.isDeleted && tx.type === 'expense')
    .flatMap((tx) =>
      (tx.owed ?? []).map((share) => {
        const amount = paid.get(share.id) ?? 0;
        return { tx, share, paid: amount, remaining: Math.max(0, roundMoney(share.amount - amount)) };
      })
    )
    .sort((a, b) => b.tx.date.localeCompare(a.tx.date));
}

export const pendingSettlements = (transactions: Transaction[]): Settlement[] =>
  settlements(transactions).filter((s) => s.remaining > 0);

/** A payback whose expense was deleted, or no longer names that person, is ordinary income again. */
export function resolvePaybacks(transactions: Transaction[]): Transaction[] {
  if (!transactions.some((tx) => tx.settles)) return transactions;
  const open = new Set(
    transactions.filter((tx) => !tx.isDeleted && tx.type === 'expense').flatMap((tx) => (tx.owed ?? []).map((s) => s.id))
  );
  return transactions.map((tx) => (tx.settles && !open.has(tx.settles) ? { ...tx, settles: undefined } : tx));
}

/** The same ID on every device, so a payback logged on two of them while offline is kept once. */
export function paybackId(shareId: string, transactions: Transaction[]): string {
  return `payback_${shareId}_${transactions.filter((tx) => tx.settles === shareId).length}`;
}
