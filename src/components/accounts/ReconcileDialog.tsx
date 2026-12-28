import React, { useState } from 'react';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { Account } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { balanceAdjustment } from '../../utils/reconcile';
import { Dialog } from '../common/Dialog';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';

interface ReconcileDialogProps {
  account: Account;
  onClose: () => void;
  onDone: (message: string) => void;
}

/** Compares the tracked balance with the real one and records the difference as a transaction. */
export const ReconcileDialog: React.FC<ReconcileDialogProps> = ({ account, onClose, onDone }) => {
  const { accountBalances, reconcileAccount, settings } = useExpense();
  const [input, setInput] = useState('');
  const isCard = account.type === 'credit_card';
  const tracked = accountBalances.get(account.id) ?? 0;
  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);
  // Banks show what a card owes as a plain number, which is a negative balance here
  const shown = isCard ? 0 - tracked : tracked;
  const value = input.trim() === '' ? NaN : Number(input);
  const actual = isCard ? 0 - value : value;
  const isNegative = !isCard && value < 0;
  const adjustment = Number.isFinite(value) ? balanceAdjustment(tracked, actual) : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(value) || isNegative) return;
    if (adjustment) reconcileAccount(account.id, actual, format(new Date(), 'yyyy-MM-dd'));
    onDone(
      adjustment
        ? `${account.name} now matches. Added an adjustment of ${money(adjustment.amount)}.`
        : `${account.name} already matches. Nothing was changed.`
    );
  };

  return (
    <Dialog title={`Reconcile ${account.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-baseline justify-between gap-3 p-3.5 rounded-xl bg-muted">
          <span className="text-sm text-fg-muted">{isCard ? 'TrackWise says you owe' : 'Balance in TrackWise'}</span>
          <span className="text-lg font-bold text-fg">{money(shown)}</span>
        </div>
        <div>
          <label htmlFor="actual-balance" className={LABEL_CLASS}>
            {isCard ? 'What you really owe now' : 'Actual balance'} ({settings.currency.symbol})
          </label>
          <input
            id="actual-balance"
            type="number"
            step="any"
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="0.00"
            className={FIELD_CLASS}
          />
          <p className="mt-1.5 text-xs text-fg-muted">
            {account.type === 'cash' ? 'Count the cash you have.' : 'Copy it from your bank app or statement.'}
          </p>
        </div>
        <div role="status" className="text-sm">
          {isNegative && <p className="p-3.5 rounded-xl bg-expense-soft text-expense-text">Only a credit card can be below zero.</p>}
          {Number.isFinite(value) && !isNegative &&
            (adjustment ? (
              <p className="p-3.5 rounded-xl bg-warn-soft text-warn-text">
                The difference is <strong>{money(adjustment.amount)}</strong>. This adds it as{' '}
                {adjustment.type === 'income' ? 'income' : 'an expense'} in "Balance Adjustment", dated today. Your opening
                balance stays the same.
              </p>
            ) : (
              <p className="p-3.5 rounded-xl bg-income-soft text-income-text">The balances match. There is nothing to change.</p>
            ))}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">
            Cancel
          </button>
          <button type="submit" disabled={!Number.isFinite(value) || isNegative} className="btn btn-primary">
            {adjustment ? 'Add adjustment' : 'Done'}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
