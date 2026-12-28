import { FilterState, Transaction } from '../types';

export type AmountReceiptFilters = Pick<FilterState, 'minAmount' | 'maxAmount' | 'receipt'>;

/** A receipt can be on this device, or only in Drive if it was added on another one. */
export const hasReceipt = (tx: Transaction): boolean =>
  !tx.receiptDeleted && Boolean(tx.receiptUrl || tx.receiptDriveId);

/** Both ends of the amount range are included, and compare with the full amount shown in the ledger. */
export const matchesAmountAndReceipt = (tx: Transaction, { minAmount, maxAmount, receipt }: AmountReceiptFilters): boolean =>
  (minAmount === undefined || tx.amount >= minAmount) &&
  (maxAmount === undefined || tx.amount <= maxAmount) &&
  (receipt === 'all' || hasReceipt(tx) === (receipt === 'with'));

/** What was typed into an amount box. Empty, negative or unfinished text means no limit. */
export function parseAmountFilter(text: string): number | undefined {
  const value = Number(text);
  return text.trim() === '' || !Number.isFinite(value) || value < 0 ? undefined : value;
}
