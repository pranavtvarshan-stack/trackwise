import { Account, Category, Transaction } from '../types';
import { isUsableAccount, methodFitsAccount } from './accounts';
import { categoryFitsType } from './bulkActions';

/** Values for a transaction that does not exist yet. */
export type TransactionDraft = Partial<Omit<Transaction, 'id' | 'createdAt'>>;
export type NewTransaction = Omit<Transaction, 'id' | 'createdAt'>;

/**
 * A copy dated today. What belongs only to the original stays behind: its receipt, its bank
 * statement reference, its recurring bill and what friends owe on it.
 */
export function duplicateOf(tx: Transaction, today: string): NewTransaction {
  return {
    title: tx.title,
    amount: tx.amount,
    type: tx.type,
    categoryId: tx.categoryId,
    date: today,
    accountId: tx.accountId,
    transferToAccountId: tx.type === 'transfer' ? tx.transferToAccountId : undefined,
    paymentMethod: tx.paymentMethod,
    notes: tx.notes,
    tags: [...(tx.tags ?? [])],
    splits: tx.splits,
    loan: tx.loan,
    ...(tx.type === 'transfer' && tx.goalId ? { goalId: tx.goalId, goalOut: tx.goalOut } : {}),
  };
}

/** False when something the copy needs is gone, so the user has to look at it before saving. */
export function canRepeat(tx: Transaction, accounts: Account[], categories: Category[]): boolean {
  const usable = (id?: string) => accounts.find((a) => a.id === id && isUsableAccount(a));
  const account = usable(tx.accountId);
  if (!account) return false;
  if (tx.type === 'transfer') return tx.transferToAccountId !== tx.accountId && Boolean(usable(tx.transferToAccountId));
  const category = categories.find((c) => c.id === tx.categoryId && !c.isDeleted);
  return methodFitsAccount(tx.paymentMethod, account.type) && Boolean(category && categoryFitsType(category, tx.type));
}
