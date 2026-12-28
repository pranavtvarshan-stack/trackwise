import React, { useState } from 'react';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { SavingsGoal } from '../../types';
import { formatCurrency, roundMoney } from '../../utils/formatters';
import { isUsableAccount } from '../../utils/accounts';
import { Dialog } from '../common/Dialog';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';

const ErrorText: React.FC<{ message: string }> = ({ message }) =>
  message ? (
    <p role="alert" className="p-3 text-xs font-semibold text-expense-text bg-expense-soft rounded-xl">
      {message}
    </p>
  ) : null;

interface GoalFormProps {
  goal: SavingsGoal | null; // null adds a new goal
  onClose: () => void;
}

export const GoalForm: React.FC<GoalFormProps> = ({ goal, onClose }) => {
  const { accounts, settings, addGoal, updateGoal } = useExpense();
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(String(goal?.targetAmount ?? ''));
  const [current, setCurrent] = useState(String(goal?.currentAmount ?? ''));
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? '');
  const [accountId, setAccountId] = useState(goal?.linkedAccountId ?? '');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetAmount = roundMoney(Number(target));
    const currentAmount = roundMoney(Number(current || 0));
    if (!name.trim()) return setError('Give the goal a name.');
    if (!(targetAmount > 0)) return setError('The target must be more than 0.');
    if (!(currentAmount >= 0)) return setError('The amount saved cannot be less than 0.');
    const values = {
      name: name.trim(),
      targetAmount,
      currentAmount,
      targetDate: targetDate || undefined,
      linkedAccountId: accountId || undefined,
    };
    if (goal) updateGoal(goal.id, values);
    else addGoal(values);
    onClose();
  };

  return (
    <Dialog title={goal ? 'Edit goal' : 'New savings goal'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorText message={error} />
        <div>
          <label htmlFor="goal-name" className={LABEL_CLASS}>Name</label>
          <input
            id="goal-name"
            autoFocus
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Emergency fund, Goa trip"
            className={FIELD_CLASS}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="goal-target" className={LABEL_CLASS}>Target ({settings.currency.symbol})</label>
            <input id="goal-target" type="number" step="any" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="50000" className={FIELD_CLASS} />
          </div>
          <div>
            <label htmlFor="goal-current" className={LABEL_CLASS}>Saved so far</label>
            <input id="goal-current" type="number" step="any" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="0" className={FIELD_CLASS} />
          </div>
        </div>
        <div>
          <label htmlFor="goal-date" className={LABEL_CLASS}>Target date (optional)</label>
          <input id="goal-date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className={FIELD_CLASS} />
          <p className="mt-1.5 text-xs text-fg-muted">With a date, you see how much to put aside each month.</p>
        </div>
        <div>
          <label htmlFor="goal-account" className={LABEL_CLASS}>Kept in (optional)</label>
          <select id="goal-account" value={accountId} onChange={(e) => setAccountId(e.target.value)} className={FIELD_CLASS}>
            <option value="">No account</option>
            {accounts
              .filter((a) => isUsableAccount(a) || a.id === accountId)
              .map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
          </select>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">Cancel</button>
          <button type="submit" className="btn btn-primary">{goal ? 'Save changes' : 'Add goal'}</button>
        </div>
      </form>
    </Dialog>
  );
};

interface ContributionDialogProps {
  goal: SavingsGoal;
  /** The suggested monthly amount, offered as a starting point. */
  suggested?: number;
  onClose: () => void;
}

export const ContributionDialog: React.FC<ContributionDialogProps> = ({ goal, suggested, onClose }) => {
  const { settings, contributeToGoal } = useExpense();
  const [amount, setAmount] = useState(suggested ? String(suggested) : '');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = roundMoney(Number(amount));
    if (!(value > 0)) return setError('Enter an amount above 0.');
    contributeToGoal(goal.id, value);
    onClose();
  };

  return (
    <Dialog title={`Add to ${goal.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorText message={error} />
        <div>
          <label htmlFor="goal-contribution" className={LABEL_CLASS}>Amount ({settings.currency.symbol})</label>
          <input
            id="goal-contribution"
            type="number"
            step="any"
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className={FIELD_CLASS}
          />
          <p className="mt-1.5 text-xs text-fg-muted">
            Saved so far: {formatCurrency(goal.currentAmount, settings.currency, settings.showDecimals)}. This only updates the
            goal. If you moved money between accounts, add that as a transfer too.
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">Cancel</button>
          <button type="submit" className="btn btn-primary">Add contribution</button>
        </div>
      </form>
    </Dialog>
  );
};

/** For date inputs and progress that depend on today. */
export const todayIso = (): string => format(new Date(), 'yyyy-MM-dd');
