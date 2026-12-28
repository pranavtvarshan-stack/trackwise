import React, { useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Edit2, Plus, Star, Trash2 } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { Account } from '../../types';
import { ACCOUNT_TYPE_ICONS, ACCOUNT_TYPE_LABELS, isUsableAccount, touchesAccount } from '../../utils/accounts';
import { formatCurrency } from '../../utils/formatters';
import { CategoryIcon } from '../common/CategoryIcon';
import { CARD_CLASS } from '../common/formStyles';
import { AccountForm } from './AccountForm';
import { DeleteAccountDialog } from './DeleteAccountDialog';

const ACTION =
  'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 transition disabled:opacity-40 disabled:cursor-not-allowed';

export const AccountManager: React.FC = () => {
  const { accounts, transactions, accountBalances, totalBalance, defaultAccount, settings, updateAccount, setDefaultAccount } =
    useExpense();
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Account | null>(null);

  const active = accounts.filter(isUsableAccount);
  const archived = accounts.filter((a) => a.isArchived);
  const counts = useMemo(
    () => new Map(accounts.map((a) => [a.id, transactions.filter((tx) => touchesAccount(tx, a.id)).length])),
    [accounts, transactions]
  );

  const renderAccount = (account: Account) => {
    const balance = accountBalances.get(account.id) ?? 0;
    const isDefault = account.id === defaultAccount?.id;
    const canDelete = active.some((a) => a.id !== account.id);
    const count = counts.get(account.id) ?? 0;
    return (
      <li key={account.id} className={`${CARD_CLASS} p-4 sm:p-5 space-y-3`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0">
              <CategoryIcon name={ACCOUNT_TYPE_ICONS[account.type]} size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate" title={account.name}>{account.name}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {ACCOUNT_TYPE_LABELS[account.type]} · {count} transaction{count === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          {isDefault && (
            <span className="flex-shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800">
              Default
            </span>
          )}
        </div>
        <div>
          <p className={`text-xl font-black tracking-tight ${balance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
            {formatCurrency(balance, settings.currency, settings.showDecimals)}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            Opening balance {formatCurrency(account.openingBalance, settings.currency, settings.showDecimals)}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          <button type="button" onClick={() => setEditing(account)} className={ACTION}>
            <Edit2 size={12} /> Edit
          </button>
          {!isDefault && !account.isArchived && (
            <button type="button" onClick={() => setDefaultAccount(account.id)} className={ACTION}>
              <Star size={12} /> Set as default
            </button>
          )}
          {account.isArchived ? (
            <button type="button" onClick={() => updateAccount(account.id, { isArchived: false })} className={ACTION}>
              <ArchiveRestore size={12} /> Restore
            </button>
          ) : (
            <button
              type="button"
              onClick={() => updateAccount(account.id, { isArchived: true })}
              disabled={isDefault}
              title={isDefault ? 'Set another account as the default first' : undefined}
              className={ACTION}
            >
              <Archive size={12} /> Archive
            </button>
          )}
          <button
            type="button"
            onClick={() => setDeleting(account)}
            disabled={!canDelete}
            title={canDelete ? undefined : 'You need at least one other active account'}
            className={`${ACTION} text-rose-600 dark:text-rose-400`}
          >
            <Trash2 size={12} /> Delete
          </button>
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">Accounts</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
            Total balance{' '}
            <strong className="text-slate-900 dark:text-white">
              {formatCurrency(totalBalance, settings.currency, settings.showDecimals)}
            </strong>{' '}
            across {accounts.length} account{accounts.length === 1 ? '' : 's'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition self-start sm:self-auto"
        >
          <Plus size={15} /> Add account
        </button>
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{active.map(renderAccount)}</ul>

      {archived.length > 0 && (
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">Archived</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Hidden when adding transactions. Their history and balances still count in your totals.
            </p>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 opacity-80">{archived.map(renderAccount)}</ul>
        </section>
      )}

      {editing && <AccountForm account={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && <DeleteAccountDialog account={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
};
