import { Account, Category, EntryType } from '../types';
import { defaultPaymentMethodFor } from './accounts';
import { NewTransaction } from './duplicate';
import { roundMoney } from './formatters';

/** A fixed ID, so two devices that both create it end up with one category. */
export const ADJUSTMENT_CATEGORY: Category = {
  id: 'cat_balance_adjustment',
  name: 'Balance Adjustment',
  icon: 'Scale',
  color: '#64748b',
  type: 'both',
};

/** What the bank itself charges on a card. */
export const CARD_FEES_CATEGORY: Category = {
  id: 'cat_card_fees',
  name: 'Interest & Fees',
  icon: 'CreditCard',
  color: '#b45309',
  type: 'expense',
};

/** What has to be added so the tracked balance matches the real one. Null when it already does. */
export function balanceAdjustment(tracked: number, actual: number): { type: EntryType; amount: number } | null {
  const difference = roundMoney(actual - tracked);
  if (difference === 0) return null;
  return { type: difference > 0 ? 'income' : 'expense', amount: Math.abs(difference) };
}

/** The adjusting transaction. The opening balance is never touched. */
export function adjustmentTransaction(
  account: Account,
  tracked: number,
  actual: number,
  today: string
): NewTransaction | null {
  const adjustment = balanceAdjustment(tracked, actual);
  return (
    adjustment && {
      ...adjustment,
      title: 'Balance adjustment',
      categoryId: ADJUSTMENT_CATEGORY.id,
      date: today,
      accountId: account.id,
      paymentMethod: defaultPaymentMethodFor(account.type),
      notes: `Reconciled on ${today}`,
      tags: [],
    }
  );
}
