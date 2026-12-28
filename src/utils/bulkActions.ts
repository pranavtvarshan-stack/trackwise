import { Category, Transaction } from '../types';
import { bump } from './accounts';

/*
 * Changes to many transactions at once. Each returns one new list, so the caller makes one state
 * update, which becomes one database transaction and one sync. Rows that do not change keep their
 * identity and `rev`.
 */

/** The one type all rows share, or null if they are mixed, include a transfer, or there are none. */
export function sharedCategoryType(transactions: Transaction[]): 'income' | 'expense' | null {
  const type = transactions[0]?.type;
  if (!type || type === 'transfer') return null;
  return transactions.every((tx) => tx.type === type) ? type : null;
}

export const categoryFitsType = (category: Category, type: Transaction['type']): boolean =>
  type !== 'transfer' && (category.type === type || category.type === 'both');

/** Sets the category of the chosen rows. Transfers and rows of the wrong type are skipped. Replaces a split. */
export function changeCategory(
  transactions: Transaction[],
  ids: ReadonlySet<string>,
  category: Category,
  now: string
): Transaction[] {
  return transactions.map((tx) =>
    !ids.has(tx.id) || tx.isDeleted || !categoryFitsType(category, tx.type) || (tx.categoryId === category.id && !tx.splits)
      ? tx
      : bump(tx, { categoryId: category.id, splits: undefined }, now)
  );
}

/** Same form as tags typed in the transaction form. ";" separates tags in the Sheet, so it cannot be part of one. */
export const normalizeTag = (input: string): string => input.replace(/[;\s]+/g, ' ').trim().toLowerCase();

export const hasTag = (tx: Transaction, tag: string): boolean =>
  (tx.tags ?? []).some((t) => t.trim().toLowerCase() === tag);

/** Adds a tag after the existing ones. Rows that already have it are left alone. */
export function addTag(
  transactions: Transaction[],
  ids: ReadonlySet<string>,
  input: string,
  now: string
): Transaction[] {
  const tag = normalizeTag(input);
  if (!tag) return transactions;
  return transactions.map((tx) =>
    !ids.has(tx.id) || tx.isDeleted || hasTag(tx, tag) ? tx : bump(tx, { tags: [...(tx.tags ?? []), tag] }, now)
  );
}

export function softDelete(transactions: Transaction[], ids: ReadonlySet<string>, now: string): Transaction[] {
  return transactions.map((tx) => (!ids.has(tx.id) || tx.isDeleted ? tx : bump(tx, { isDeleted: true }, now)));
}

/** Brings deleted rows back as a newer version, so they win even if the deletion has already synced. */
export function restoreDeleted(transactions: Transaction[], ids: ReadonlySet<string>, now: string): Transaction[] {
  return transactions.map((tx) => (ids.has(tx.id) && tx.isDeleted ? bump(tx, { isDeleted: false }, now) : tx));
}
