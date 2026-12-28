import React, { useState } from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { Account, AccountType } from '../../types';
import { ACCOUNT_TYPE_LABELS } from '../../utils/accounts';
import { formatCurrency, roundMoney } from '../../utils/formatters';
import { Dialog } from '../common/Dialog';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';

interface AccountFormProps {
  account: Account | null; // null adds a new account
  onClose: () => void;
}

export const AccountForm: React.FC<AccountFormProps> = ({ account, onClose }) => {
  const { accounts, accountBalances, settings, addAccount, updateAccount } = useExpense();
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'bank');
  const [openingBalance, setOpeningBalance] = useState(String(account?.openingBalance ?? ''));
  const [isDefault, setIsDefault] = useState(false);
  const [creditLimit, setCreditLimit] = useState(String(account?.creditLimit ?? ''));
  const [statementDay, setStatementDay] = useState(String(account?.statementDay ?? ''));
  const [dueDay, setDueDay] = useState(String(account?.dueDay ?? ''));
  const [interestRate, setInterestRate] = useState(String(account?.interestRate ?? ''));
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const balance = openingBalance.trim() === '' ? 0 : Number(openingBalance);
    if (!cleanName) return setError('Give the account a name.');
    if (!Number.isFinite(balance)) return setError('Enter the opening balance as a number.');
    if (accounts.some((a) => a.id !== account?.id && a.name.toLowerCase() === cleanName.toLowerCase())) {
      return setError(`You already have an account called "${cleanName}".`);
    }
    const isCard = type === 'credit_card';
    const optional = (value: string) => (isCard && value.trim() !== '' ? Number(value) : undefined);
    const limit = optional(creditLimit);
    const days = { statementDay: optional(statementDay), dueDay: optional(dueDay) };
    if (limit !== undefined && !(limit > 0)) return setError('Enter the credit limit as a number above 0, or leave it empty.');
    if (Object.values(days).some((d) => d !== undefined && !(Number.isInteger(d) && d >= 1 && d <= 31))) {
      return setError('The statement day and due day must be between 1 and 31.');
    }
    const rate = optional(interestRate);
    if (rate !== undefined && !(rate > 0 && rate <= 100)) return setError('Enter the interest rate as a percentage a year, up to 100, or leave it empty.');
    // Bank, cash and wallet money cannot be below zero. An account that already is can still be renamed.
    const before = account ? accountBalances.get(account.id) ?? 0 : 0;
    const after = roundMoney(before + balance - (account?.openingBalance ?? 0));
    if (!isCard && after < 0 && (after < before || account?.type === 'credit_card')) {
      return setError(`Only a credit card can be below zero. This would leave the account at ${formatCurrency(after, settings.currency, true)}.`);
    }
    const values = {
      name: cleanName,
      type,
      openingBalance: roundMoney(balance),
      creditLimit: limit === undefined ? undefined : roundMoney(limit),
      ...days,
      interestRate: rate,
    };
    if (account) updateAccount(account.id, values);
    else addAccount({ ...values, isDefault });
    onClose();
  };

  return (
    <Dialog title={account ? 'Edit account' : 'Add account'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p role="alert" className="p-3 text-xs font-semibold text-expense-text bg-expense-soft rounded-xl">
            {error}
          </p>
        )}
        <div>
          <label htmlFor="account-name" className={LABEL_CLASS}>Name</label>
          <input
            id="account-name"
            autoFocus
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. HDFC Savings"
            className={FIELD_CLASS}
          />
        </div>
        <div>
          <label htmlFor="account-type" className={LABEL_CLASS}>Type</label>
          <select id="account-type" value={type} onChange={(e) => setType(e.target.value as AccountType)} className={FIELD_CLASS}>
            {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((t) => (
              <option key={t} value={t}>{ACCOUNT_TYPE_LABELS[t]}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="account-opening" className={LABEL_CLASS}>Opening balance ({settings.currency.symbol})</label>
          <input
            id="account-opening"
            type="number"
            step="any"
            value={openingBalance}
            onChange={(e) => setOpeningBalance(e.target.value)}
            placeholder="0.00"
            className={FIELD_CLASS}
          />
          <p className="mt-1.5 text-xs text-fg-muted">
            {type === 'credit_card'
              ? 'What you owed before your first TrackWise entry, as a negative number. For example, -5000.'
              : 'What the account held before your first TrackWise entry.'}
          </p>
        </div>
        {type === 'credit_card' && (
          <fieldset className="p-3.5 rounded-2xl bg-muted border border-line space-y-3">
            <legend className="sr-only">Card details, all optional</legend>
            <div>
              <label htmlFor="card-limit" className={LABEL_CLASS}>Credit limit ({settings.currency.symbol})</label>
              <input
                id="card-limit"
                type="number"
                step="any"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                placeholder="e.g. 100000"
                className={FIELD_CLASS}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="card-statement" className={LABEL_CLASS}>Statement day</label>
                <input
                  id="card-statement"
                  type="number"
                  value={statementDay}
                  onChange={(e) => setStatementDay(e.target.value)}
                  placeholder="1 to 31"
                  className={FIELD_CLASS}
                />
              </div>
              <div>
                <label htmlFor="card-due" className={LABEL_CLASS}>Due day</label>
                <input
                  id="card-due"
                  type="number"
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                  placeholder="1 to 31"
                  className={FIELD_CLASS}
                />
              </div>
            </div>
            <div>
              <label htmlFor="card-rate" className={LABEL_CLASS}>Interest rate (% a year)</label>
              <input
                id="card-rate"
                type="number"
                step="any"
                value={interestRate}
                onChange={(e) => setInterestRate(e.target.value)}
                placeholder="e.g. 42"
                className={FIELD_CLASS}
              />
              <p className="mt-1.5 text-xs text-fg-muted">It is on your card statement. For a monthly rate, multiply by 12.</p>
            </div>
            <p className="text-xs text-fg-muted">Optional. Days of the month when the statement is made and the payment is due.</p>
          </fieldset>
        )}
        {!account && (
          <label className="flex items-center gap-2 text-xs font-semibold text-fg cursor-pointer">
            <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="w-4 h-4" />
            Use as the default for new transactions
          </label>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            {account ? 'Save changes' : 'Add account'}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
