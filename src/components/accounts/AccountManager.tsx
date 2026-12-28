import React, { useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Edit2, Plus, Scale, Star, Trash2 } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { Account } from '../../types';
import { ACCOUNT_TYPE_ICONS, ACCOUNT_TYPE_LABELS, isUsableAccount, touchesAccount } from '../../utils/accounts';
import { formatCurrency } from '../../utils/formatters';
import { CategoryIcon } from '../common/CategoryIcon';
import { ACCOUNT_TILES } from '../common/accountTiles';
import { billPayment, cardStatus } from '../../utils/creditCards';
import { TransactionDraft } from '../../utils/duplicate';
import { format } from 'date-fns';
import { AccountForm } from './AccountForm';
import { CardDetails } from './CardDetails';
import { DeleteAccountDialog } from './DeleteAccountDialog';
import { ReconcileDialog } from './ReconcileDialog';

const ACTION =
  'inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-full text-xs font-semibold text-fg bg-surface hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

interface AccountManagerProps {
  /** Opens the form for a new transaction with these values filled in. */
  onOpenDraft: (draft: TransactionDraft) => void;
}

export const AccountManager: React.FC<AccountManagerProps> = ({ onOpenDraft }) => {
  const { accounts, transactions, accountBalances, totalBalance, defaultAccount, settings, updateAccount, setDefaultAccount } =
    useExpense();
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const [reconciling, setReconciling] = useState<Account | null>(null);
  const [message, setMessage] = useState('');
  const today = format(new Date(), 'yyyy-MM-dd');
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
    const card = account.type === 'credit_card' ? cardStatus(account, balance, transactions, today) : null;
    const payment = card && billPayment(account, card.used, accounts);
    return (
      <li key={account.id} className={`${ACCOUNT_TILES[account.type]} rounded-3xl p-4 sm:p-5 space-y-3`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-surface text-fg flex items-center justify-center flex-shrink-0">
              <CategoryIcon name={ACCOUNT_TYPE_ICONS[account.type]} size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-fg truncate" title={account.name}>{account.name}</p>
              <p className="text-xs text-fg-muted">
                {ACCOUNT_TYPE_LABELS[account.type]} · {count} transaction{count === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          {isDefault && (
            <span className="flex-shrink-0 px-2 py-0.5 rounded-full text-xs font-semibold bg-accent-soft text-accent-text border border-accent-line">
              Default
            </span>
          )}
        </div>
        <div>
          <p className={`text-2xl font-bold tracking-tight ${balance < 0 ? 'text-expense-text': 'text-fg'}`}>
            {formatCurrency(balance, settings.currency, settings.showDecimals)}
          </p>
          <p className="text-xs text-fg-muted">
            Opening balance {formatCurrency(account.openingBalance, settings.currency, settings.showDecimals)}
          </p>
        </div>
        {card && (
          <CardDetails
            name={account.name}
            limit={account.creditLimit}
            status={card}
            onPay={payment ? () => onOpenDraft(payment) : undefined}
          />
        )}
        <div className="flex flex-wrap gap-1.5 pt-1">
          <button type="button" onClick={() => setEditing(account)} className={ACTION}>
            <Edit2 size={12} /> Edit
          </button>
          <button type="button" onClick={() => setReconciling(account)} className={ACTION}>
            <Scale size={12} /> Reconcile balance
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
            className={`${ACTION} text-expense-text`}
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
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-fg">Accounts</h2>
          <p className="text-xs text-fg-muted font-medium mt-0.5">
            Total balance{' '}
            <strong className="text-fg">
              {formatCurrency(totalBalance, settings.currency, settings.showDecimals)}
            </strong>{' '}
            across {accounts.length} account{accounts.length === 1 ? '' : 's'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="btn btn-primary self-start sm:self-auto"
        >
          <Plus size={15} /> Add account
        </button>
      </div>

      {message && (
        <p role="status" className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-income-soft border border-income-line text-income-text">
          {message}
        </p>
      )}

      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start">{active.map(renderAccount)}</ul>

      {archived.length > 0 && (
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-fg">Archived</h3>
            <p className="text-xs text-fg-muted">
              Hidden when adding transactions. Their history and balances still count in your totals.
            </p>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 opacity-80">{archived.map(renderAccount)}</ul>
        </section>
      )}

      {editing && <AccountForm account={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {reconciling && (
        <ReconcileDialog
          account={reconciling}
          onClose={() => setReconciling(null)}
          onDone={(text) => {
            setReconciling(null);
            setMessage(text);
          }}
        />
      )}
      {deleting && <DeleteAccountDialog account={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
};
