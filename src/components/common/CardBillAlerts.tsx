import React from 'react';
import { CreditCard } from 'lucide-react';
import { addDays, format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { isUsableAccount } from '../../utils/accounts';
import { billPayment, cardBill } from '../../utils/creditCards';
import { TransactionDraft } from '../../utils/duplicate';
import { formatCurrency, formatDateDisplay } from '../../utils/formatters';
import { useInterestText } from './useInterestText';

const REMIND_DAYS = 7;

/** Card bills that are due within a week or late. Shows nothing otherwise. */
export const CardBillAlerts: React.FC<{ onOpenDraft: (draft: TransactionDraft) => void }> = ({ onOpenDraft }) => {
  const { accounts, transactions, settings } = useExpense();
  const interestText = useInterestText();
  const today = format(new Date(), 'yyyy-MM-dd');
  const soon = format(addDays(new Date(), REMIND_DAYS), 'yyyy-MM-dd');
  const due = accounts
    .filter((a) => a.type === 'credit_card' && isUsableAccount(a))
    .flatMap((card) => {
      const bill = cardBill(card, transactions, today);
      return bill && bill.remaining > 0 && bill.dueDate && bill.dueDate <= soon ? [{ card, bill, dueDate: bill.dueDate }] : [];
    });
  if (due.length === 0) return null;
  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);

  return (
    <section aria-labelledby="card-bills-title" className="card p-5 space-y-3">
      <h3 id="card-bills-title" className="text-base font-semibold text-fg">Card bills to pay</h3>
      <ul className="space-y-2">
        {due.map(({ card, bill, dueDate }) => {
          const payment = billPayment(card, bill.remaining, accounts);
          const interest = interestText(card, bill);
          return (
            <li
              key={card.id}
              className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                bill.isOverdue ? 'bg-expense-soft border-expense-line text-expense-text' : 'bg-warn-soft border-warn-line text-warn-text'
              }`}
            >
              <div className="flex gap-2.5 min-w-0">
                <CreditCard size={17} aria-hidden="true" className="flex-shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold break-words">
                    {card.name}: {money(bill.remaining)} {bill.isOverdue ? 'was due' : 'is due'} {formatDateDisplay(dueDate)}
                  </p>
                  {interest && <p className="mt-0.5 text-xs">{interest}</p>}
                </div>
              </div>
              {payment && (
                <button type="button" onClick={() => onOpenDraft(payment)} aria-label={`Pay ${card.name} bill`} className="btn btn-secondary flex-shrink-0 self-start sm:self-auto">
                  Pay bill
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
