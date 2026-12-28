import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { Account } from '../../types';
import { CardBill, interestEstimate } from '../../utils/creditCards';
import { formatCurrency, formatDate } from '../../utils/formatters';

/** What not paying the rest of a bill would cost, in words. Empty without an interest rate. */
export function useInterestText(): (card: Account, bill: CardBill) => string {
  const { transactions, settings } = useExpense();
  const money = (n: number) => formatCurrency(n, settings.currency, true);
  return (card, bill) => {
    const estimate = interestEstimate(card, bill, transactions, format(new Date(), 'yyyy-MM-dd'));
    if (!estimate) return '';
    const cost = `about ${money(estimate.soFar)}, then ${money(estimate.perDay)} a day, plus tax.`;
    return bill.isOverdue
      ? `Interest so far may be ${cost}`
      : `If you do not pay it by ${formatDate(bill.dueDate!)}, interest may be ${cost}`;
  };
}
