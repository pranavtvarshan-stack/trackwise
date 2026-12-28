import React, { useState } from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { Account, AccountType } from '../../types';
import { ACCOUNT_TYPE_LABELS } from '../../utils/accounts';
import { roundMoney } from '../../utils/formatters';
import { Dialog } from '../common/Dialog';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';

interface AccountFormProps {
  account: Account | null; // null adds a new account
  onClose: () => void;
}

export const AccountForm: React.FC<AccountFormProps> = ({ account, onClose }) => {
  const { accounts, settings, addAccount, updateAccount } = useExpense();
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'bank');
  const [openingBalance, setOpeningBalance] = useState(String(account?.openingBalance ?? ''));
  const [isDefault, setIsDefault] = useState(false);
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
    const values = { name: cleanName, type, openingBalance: roundMoney(balance) };
    if (account) updateAccount(account.id, values);
    else addAccount({ ...values, isDefault });
    onClose();
  };

  return (
    <Dialog title={account ? 'Edit account' : 'Add account'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p role="alert" className="p-3 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 rounded-xl">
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
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            {type === 'credit_card'
              ? 'What you owed before your first TrackWise entry, as a negative number. For example, -5000.'
              : 'What the account held before your first TrackWise entry.'}
          </p>
        </div>
        {!account && (
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="w-4 h-4" />
            Use as the default for new transactions
          </label>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl">
            Cancel
          </button>
          <button type="submit" className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl">
            {account ? 'Save changes' : 'Add account'}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
