import React, { useState } from 'react';
import { DateField } from '../common/DateField';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { SavingsGoal } from '../../types';
import { formatCurrency, roundMoney } from '../../utils/formatters';
import { defaultPaymentMethodFor, isUsableAccount } from '../../utils/accounts';
import { goalTransfer } from '../../utils/goals';
import { NewTransaction } from '../../utils/duplicate';
import { FundsGate } from '../common/FundsGate';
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
  const { settings, addGoal, updateGoal } = useExpense();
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
            <label htmlFor="goal-current" className={LABEL_CLASS}>{goal ? 'Starting amount' : 'Saved so far'}</label>
            <input id="goal-current" type="number" step="any" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="0" className={FIELD_CLASS} />
          </div>
        </div>
        <div>
          <label htmlFor="goal-date" className={LABEL_CLASS}>Target date (optional)</label>
          <DateField id="goal-date" label="Target date" value={targetDate} onChange={setTargetDate} canClear />
          <p className="mt-1.5 text-xs text-fg-muted">With a date, you see how much to put aside each month.</p>
        </div>
        <div>
          <label htmlFor="goal-account" className={LABEL_CLASS}>Kept in {Number(current) > 0 ? '' : '(optional)'}</label>
          <SavingsAccountSelect id="goal-account" value={accountId} onChange={setAccountId} blank="No account" />
          <p className="mt-1.5 text-xs text-fg-muted">
            {Number(current) > 0
              ? `${goal ? 'The starting amount' : 'What you have saved so far'} is reserved in this account.`
              : 'New savings go here unless you choose another account.'}
          </p>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">Cancel</button>
          <button type="submit" className="btn btn-primary">{goal ? 'Save changes' : 'Add goal'}</button>
        </div>
      </form>
    </Dialog>
  );
};

/** Accounts that can hold savings. Money owed on a card cannot be set aside. */
const SavingsAccountSelect: React.FC<{ id: string; value: string; onChange: (id: string) => void; blank?: string }> = ({
  id,
  value,
  onChange,
  blank = 'Choose an account',
}) => {
  const { accounts } = useExpense();
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={FIELD_CLASS}>
      <option value="">{blank}</option>
      {accounts
        .filter((a) => (isUsableAccount(a) && a.type !== 'credit_card') || a.id === value)
        .map((a) => (
          <option key={a.id} value={a.id}>{a.name}</option>
        ))}
    </select>
  );
};

interface MoveGoalMoneyProps {
  goal: SavingsGoal;
  /** Puts money in, or takes it out. */
  mode: 'in' | 'out';
  /** The suggested monthly amount, offered as a starting point. */
  suggested?: number;
  onClose: () => void;
}

export const MoveGoalMoneyDialog: React.FC<MoveGoalMoneyProps> = ({ goal, mode, suggested, onClose }) => {
  const { accounts, goalFunds, reserved, accountBalances, defaultAccount, settings, addTransaction, updateGoal } =
    useExpense();
  const isOut = mode === 'out';
  const funds = goalFunds.get(goal.id);
  const holders = [...(funds?.byAccount ?? [])].filter(([id]) => id);
  const usable = (id?: string) => (accounts.some((a) => a.id === id && isUsableAccount(a) && a.type !== 'credit_card') ? id! : '');
  const usual = usable(defaultAccount?.id);

  const [amount, setAmount] = useState(suggested ? String(suggested) : '');
  const [date, setDate] = useState(todayIso());
  const [from, setFrom] = useState(isOut ? holders[0]?.[0] ?? '' : usual);
  const [to, setTo] = useState(isOut ? holders[0]?.[0] ?? '' : usable(goal.linkedAccountId) || usual);
  const [error, setError] = useState('');
  /** Checked against the balances before it is saved. */
  const [pending, setPending] = useState<NewTransaction | null>(null);

  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);
  const nameOf = (id: string) => accounts.find((a) => a.id === id)?.name ?? '';
  const inFrom = funds?.byAccount.get(from) ?? 0;
  const freeIn = roundMoney((accountBalances.get(from) ?? 0) - (reserved.get(from) ?? 0));
  const change = (set: (v: string) => void) => (value: string) => {
    set(value);
    setError('');
  };

  const save = () => {
    const value = roundMoney(Number(amount));
    if (!(value > 0)) return setError('Enter an amount above 0.');
    if (!date) return setError('Choose a date.');
    if (!from || !to) return setError('Choose both accounts.');
    if (isOut && value > inFrom) return setError(`Only ${money(inFrom)} of this goal is in ${nameOf(from)}.`);
    const tx = goalTransfer(goal, {
      amount: value,
      date,
      from,
      to,
      isOut,
      paymentMethod: defaultPaymentMethodFor(accounts.find((a) => a.id === from)?.type),
    });
    setPending(tx);
  };

  const commit = (tx: NewTransaction) => {
    addTransaction(tx);
    // Remember the choice for next time, unless a starting amount is still waiting for its account
    if (!isOut && !goal.linkedAccountId && goal.currentAmount === 0) updateGoal(goal.id, { linkedAccountId: to });
    onClose();
  };

  return (
    <>
    <Dialog title={isOut ? `Take money out of ${goal.name}` : `Add to ${goal.name}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="space-y-4"
      >
        <ErrorText message={error} />
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="goal-contribution" className={LABEL_CLASS}>Amount ({settings.currency.symbol})</label>
            <input
              id="goal-contribution"
              type="number"
              step="any"
              autoFocus
              value={amount}
              onChange={(e) => change(setAmount)(e.target.value)}
              placeholder="0.00"
              className={FIELD_CLASS}
            />
          </div>
          <div>
            <label htmlFor="goal-money-date" className={LABEL_CLASS}>Date</label>
            <DateField id="goal-money-date" label="Date" value={date} onChange={change(setDate)} />
          </div>
        </div>
        <div>
          <label htmlFor="goal-from" className={LABEL_CLASS}>{isOut ? 'Saved in' : 'From account'}</label>
          {isOut ? (
            <select id="goal-from" value={from} onChange={(e) => change(setFrom)(e.target.value)} className={FIELD_CLASS}>
              {holders.map(([id, held]) => (
                <option key={id} value={id}>{nameOf(id)} ({money(held)})</option>
              ))}
            </select>
          ) : (
            <SavingsAccountSelect id="goal-from" value={from} onChange={change(setFrom)} />
          )}
          {!isOut && from && <p className="mt-1.5 text-xs text-fg-muted">{money(freeIn)} free to spend</p>}
        </div>
        <div>
          <label htmlFor="goal-to" className={LABEL_CLASS}>{isOut ? 'Move to' : 'Saving in account'}</label>
          <SavingsAccountSelect id="goal-to" value={to} onChange={change(setTo)} />
        </div>
        {from && to && (
          <p role="status" className="p-3 rounded-xl bg-muted text-xs text-fg">
            {from === to
              ? isOut
                ? `The money stays in ${nameOf(from)} and is free to spend again.`
                : `No money moves. This part of ${nameOf(from)} is reserved for ${goal.name}.`
              : `Records a transfer from ${nameOf(from)} to ${nameOf(to)}${isOut ? '.' : `, and reserves it there for ${goal.name}.`}`}
          </p>
        )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">Cancel</button>
            <button type="submit" className="btn btn-primary">{isOut ? 'Take out' : 'Add contribution'}</button>
          </div>
      </form>
    </Dialog>
    {pending && (
      <FundsGate
        change={(txs) => [{ ...pending, id: 'new', createdAt: '' }, ...txs]}
        date={date}
        canUseGoalMoney={false}
        describe={isOut ? undefined : (w) => `${w.accountName} has only ${money(w.available)} free to set aside.`}
        onReady={() => commit(pending)}
        onClose={() => setPending(null)}
        onChangeAccount={() => {
          setPending(null);
          document.getElementById('goal-from')?.focus();
        }}
      />
    )}
    </>
  );
};

/** Deleting a goal never loses its money. The user chooses where it goes. */
export const DeleteGoalDialog: React.FC<{ goal: SavingsGoal; onClose: () => void }> = ({ goal, onClose }) => {
  const { accounts, accountBalances, goalFunds, settings, deleteGoal } = useExpense();
  const [move, setMove] = useState(false);
  const [target, setTarget] = useState('');
  const [error, setError] = useState('');
  const funds = goalFunds.get(goal.id);
  const saved = funds?.saved ?? 0;
  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);
  const held = [...(funds?.byAccount ?? [])].filter(([id]) => id);
  const places = held.map(([id, n]) => `${money(n)} in ${accounts.find((a) => a.id === id)?.name}`);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (move && !target) return setError('Choose the account to move the money to.');
    // A goal can hold more than its account really has, if the money was used for something else
    const lacking = move && held.find(([id, n]) => id !== target && (accountBalances.get(id) ?? 0) < n);
    if (lacking) {
      const [id] = lacking;
      return setError(
        `${accounts.find((a) => a.id === id)?.name} has only ${money(Math.max(0, accountBalances.get(id) ?? 0))}. Keep the money where it is, or add money to that account first.`
      );
    }
    deleteGoal(goal.id, move ? target : undefined);
    onClose();
  };

  return (
    <Dialog title={`Delete ${goal.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorText message={error} />
        {saved > 0 ? (
          <p className="text-sm text-fg">
            This goal holds <strong>{money(saved)}</strong>
            {places.length > 0 && ` (${places.join(', ')})`}. It becomes regular savings that you can spend.
          </p>
        ) : (
          <p className="text-sm text-fg">This goal holds no money. Your accounts are not affected.</p>
        )}
        {held.length > 0 && (
          <fieldset className="space-y-2">
            <legend className={LABEL_CLASS}>What to do with the money</legend>
            {([[false, 'Keep it where it is'], [true, 'Move it to another account']] as const).map(([value, label]) => (
              <label key={label} className="flex items-center gap-2.5 min-h-[44px] px-3.5 rounded-xl border border-line-strong text-sm font-medium text-fg cursor-pointer">
                <input type="radio" name="goal-money" checked={move === value} onChange={() => setMove(value)} className="w-4 h-4 accent-accent" />
                {label}
              </label>
            ))}
            {move && (
              <div className="pt-1">
                <label htmlFor="goal-move-to" className={LABEL_CLASS}>Move to</label>
                <SavingsAccountSelect
                  id="goal-move-to"
                  value={target}
                  onChange={(id) => {
                    setTarget(id);
                    setError('');
                  }}
                />
              </div>
            )}
          </fieldset>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">Cancel</button>
          <button type="submit" className="btn bg-expense hover:bg-expense-hover text-white">Delete goal</button>
        </div>
      </form>
    </Dialog>
  );
};

/** For date inputs and progress that depend on today. */
export const todayIso = (): string => format(new Date(), 'yyyy-MM-dd');
