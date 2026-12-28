import React from 'react';
import { CreditCard } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { Account } from '../../types';
import { CardBill, CardStatus } from '../../utils/creditCards';
import { useInterestText } from '../common/useInterestText';
import { formatCurrency, formatDate, formatDateDisplay } from '../../utils/formatters';
import { ProgressBar } from '../common/ProgressBar';

interface CardDetailsProps {
  card: Account;
  bill: CardBill | null;
  status: CardStatus;
  /** Undefined when there is nothing to pay, or no bank account to pay from. */
  onPay?: () => void;
  onAddFee: () => void;
}

/** Limit, billing cycle and due date of a credit card. */
export const CardDetails: React.FC<CardDetailsProps> = ({ card, bill, status, onPay, onAddFee }) => {
  const { settings } = useExpense();
  const interestText = useInterestText();
  const { name, creditLimit: limit } = card;
  const money = (n: number) => formatCurrency(n, settings.currency, false);
  const { utilization, available, cycle } = status;
  const dueDate = bill?.remaining ? bill.dueDate : status.dueDate;
  const interest = bill && interestText(card, bill);
  const isEmpty = utilization === undefined && !cycle && !dueDate;

  return (
    <div className="p-3 rounded-2xl bg-surface space-y-2.5 text-xs">
      {utilization !== undefined && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap justify-between gap-x-3">
            <span className="font-semibold text-fg">{utilization}% of limit used</span>
            <span className="text-fg-muted">
              {available! >= 0 ? `You can still spend ${money(available!)}` : `${money(-available!)} over ${money(limit!)}`}
            </span>
          </div>
          <ProgressBar
            percentage={utilization}
            label={`${name} credit limit used`}
            tone={utilization >= 75 ? 'expense' : utilization >= 30 ? 'warn' : 'income'}
          />
        </div>
      )}
      {limit !== undefined && <p className="text-fg-muted">Limit {money(limit)}</p>}
      {bill && (
        <div className={`p-2.5 rounded-xl ${bill.remaining === 0 ? 'bg-income-soft text-income-text' : bill.isOverdue ? 'bg-expense-soft text-expense-text' : 'bg-muted text-fg'}`}>
          <p className="font-semibold">
            {bill.remaining === 0
              ? `Bill of ${money(bill.billed)} is paid`
              : `${money(bill.remaining)} left to pay of the ${money(bill.billed)} bill`}
          </p>
          {bill.remaining > 0 && bill.dueDate && (
            <p>{bill.isOverdue ? 'It was due' : 'Pay it by'} {formatDate(bill.dueDate)}{bill.isOverdue ? '.' : ' to avoid interest.'}</p>
          )}
          {interest && <p className="mt-1">{interest}</p>}
        </div>
      )}
      {(cycle || dueDate) && (
        <dl className="grid grid-cols-2 gap-3">
          {cycle && (
            <div>
              <dt className="text-fg-muted">Unbilled this cycle</dt>
              <dd className="font-semibold text-fg">{money(cycle.spent)}</dd>
              <dd className="text-fg-muted">until {formatDateDisplay(cycle.end)}</dd>
            </div>
          )}
          {dueDate && (
            <div>
              <dt className="text-fg-muted">{bill?.isOverdue ? 'Payment was due' : 'Next payment due'}</dt>
              <dd className="font-semibold text-fg">{formatDateDisplay(dueDate)}</dd>
            </div>
          )}
        </dl>
      )}
      {isEmpty && <p className="text-fg-muted">Edit this card to add its limit, statement day, due day and interest rate.</p>}
      <button
        type="button"
        onClick={onPay}
        disabled={!onPay}
        title={onPay ? undefined : status.used > 0 ? 'Add a bank account to pay from' : 'Nothing to pay'}
        className="btn btn-primary w-full"
      >
        <CreditCard size={15} aria-hidden="true" />
        Pay card bill
      </button>
      <button type="button" onClick={onAddFee} aria-label={`Add interest or fee to ${name}`} className="btn btn-secondary w-full">
        Add interest or fee
      </button>
    </div>
  );
};
