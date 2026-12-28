import React from 'react';
import { CreditCard } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { CardStatus } from '../../utils/creditCards';
import { formatCurrency, formatDateDisplay } from '../../utils/formatters';
import { ProgressBar } from '../common/ProgressBar';

interface CardDetailsProps {
  name: string;
  limit?: number;
  status: CardStatus;
  /** Undefined when there is nothing to pay, or no bank account to pay from. */
  onPay?: () => void;
}

/** Limit, billing cycle and due date of a credit card. */
export const CardDetails: React.FC<CardDetailsProps> = ({ name, limit, status, onPay }) => {
  const { settings } = useExpense();
  const money = (n: number) => formatCurrency(n, settings.currency, false);
  const { utilization, available, cycle, dueDate } = status;
  const isEmpty = utilization === undefined && !cycle && !dueDate;

  return (
    <div className="p-3 rounded-2xl bg-surface space-y-2.5 text-xs">
      {utilization !== undefined && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap justify-between gap-x-3">
            <span className="font-semibold text-fg">{utilization}% of limit used</span>
            <span className="text-fg-muted">
              {available! >= 0 ? `${money(available!)} left of ${money(limit!)}` : `${money(-available!)} over ${money(limit!)}`}
            </span>
          </div>
          <ProgressBar
            percentage={utilization}
            label={`${name} credit limit used`}
            tone={utilization >= 75 ? 'expense' : utilization >= 30 ? 'warn' : 'income'}
          />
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
              <dt className="text-fg-muted">Next payment due</dt>
              <dd className="font-semibold text-fg">{formatDateDisplay(dueDate)}</dd>
            </div>
          )}
        </dl>
      )}
      {isEmpty && <p className="text-fg-muted">Edit this card to add its limit, statement day and due day.</p>}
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
    </div>
  );
};
