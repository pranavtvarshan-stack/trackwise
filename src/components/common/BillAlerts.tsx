import React, { useMemo } from 'react';
import { AlertTriangle, ArrowRightLeft } from 'lucide-react';
import { addDays, format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { defaultPaymentMethodFor } from '../../utils/accounts';
import { BillShortage, billShortages, FORECAST_DAYS } from '../../utils/billForecast';
import { TransactionDraft } from '../../utils/duplicate';
import { formatCurrency, formatDate, formatDateDisplay, roundMoney } from '../../utils/formatters';

interface BillAlertsProps {
  onOpenDraft: (draft: TransactionDraft) => void;
}

/** "Netflix (26 Jan) and Rent (1 Feb)", or the first one and how many follow. */
function laterBills(bills: BillShortage['later']): string {
  const [first, second] = bills.map((b) => `${b.title} (${formatDate(b.date)})`);
  if (bills.length > 2) return `${first} and ${bills.length - 1} more bills`;
  return second ? `${first} and ${second}` : first;
}

/** Accounts that cannot cover their recurring bills in the next 30 days. Shows nothing when all can. */
export const BillAlerts: React.FC<BillAlertsProps> = ({ onOpenDraft }) => {
  const { accounts, accountBalances, reserved, recurring, settings } = useExpense();
  const today = format(new Date(), 'yyyy-MM-dd');
  const shortages = useMemo(
    () => billShortages(accounts, accountBalances, reserved, recurring, today),
    [accounts, accountBalances, reserved, recurring, today]
  );
  if (shortages.length === 0) return null;

  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);
  const accountOf = (id?: string) => accounts.find((a) => a.id === id);
  const soon = format(addDays(new Date(), 7), 'yyyy-MM-dd');

  return (
    <section aria-labelledby="bill-alerts-title" className="card p-5 space-y-3">
      <div>
        <h3 id="bill-alerts-title" className="text-base font-semibold text-fg">Not enough money for bills</h3>
        <p className="text-xs text-fg-muted">Checked for the next {FORECAST_DAYS} days</p>
      </div>
      <ul className="space-y-2">
        {shortages.map((s) => {
          const account = accountOf(s.accountId);
          const payer = accountOf(s.payFromId);
          const isSoon = s.date <= soon;
          const extra = roundMoney(s.totalShort - s.shortBy);
          const notes = [
            s.reserved > 0 && `${money(s.reserved)} there is saved for goals.`,
            s.countsIncome && 'This already counts recurring income expected before then.',
            !payer && 'No other account can spare that much.',
          ].filter(Boolean);
          return (
            <li
              key={s.accountId}
              className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                isSoon ? 'bg-expense-soft border-expense-line' : 'bg-warn-soft border-warn-line'
              }`}
            >
              <div className={`flex gap-2.5 min-w-0 ${isSoon ? 'text-expense-text' : 'text-warn-text'}`}>
                <AlertTriangle size={17} aria-hidden="true" className="flex-shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold break-words">
                    {account?.name} needs {money(s.shortBy)} more for {s.title}
                    {s.others > 0 && ` and ${s.others} more bill${s.others === 1 ? '' : 's'}`} on {formatDateDisplay(s.date)}
                  </p>
                  {extra > 0 && (
                    <p className="mt-0.5 text-xs">
                      {laterBills(s.later)} {s.later.length === 1 ? 'needs' : 'need'} {money(extra)} more after that.
                    </p>
                  )}
                  {notes.length > 0 && <p className="mt-0.5 text-xs">{notes.join(' ')}</p>}
                </div>
              </div>
              {payer && (
                <div className="flex flex-wrap gap-2 flex-shrink-0">
                  {(extra > 0 && s.canPayAll ? [s.shortBy, s.totalShort] : [s.shortBy]).map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      onClick={() =>
                        onOpenDraft({
                          type: 'transfer',
                          title: amount === s.shortBy ? `Transfer for ${s.title}` : 'Transfer for bills',
                          amount,
                          accountId: payer.id,
                          transferToAccountId: s.accountId,
                          paymentMethod: defaultPaymentMethodFor(payer.type),
                          categoryId: '',
                        })
                      }
                      className="btn btn-secondary"
                    >
                      <ArrowRightLeft size={15} aria-hidden="true" />
                      {amount === s.shortBy ? `Transfer ${money(amount)}` : `${money(amount)} for all`}
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
