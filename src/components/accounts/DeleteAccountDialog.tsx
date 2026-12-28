import React, { useState } from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { Account } from '../../types';
import { isUsableAccount, touchesAccount } from '../../utils/accounts';
import { formatCurrency } from '../../utils/formatters';
import { AccountSelect } from '../common/AccountSelect';
import { Dialog } from '../common/Dialog';
import { LABEL_CLASS } from '../common/formStyles';

interface DeleteAccountDialogProps {
  account: Account;
  onClose: () => void;
}

export const DeleteAccountDialog: React.FC<DeleteAccountDialogProps> = ({ account, onClose }) => {
  const { accounts, transactions, recurring, settings, deleteAccount } = useExpense();
  const targets = accounts.filter((a) => a.id !== account.id && isUsableAccount(a));
  const [targetId, setTargetId] = useState(targets.length === 1 ? targets[0].id : '');

  const transactionCount = transactions.filter((tx) => touchesAccount(tx, account.id)).length;
  const recurringCount = recurring.filter((r) => r.accountId === account.id).length;
  const collapsing = targetId
    ? transactions.filter((tx) => tx.type === 'transfer' && touchesAccount(tx, account.id) && touchesAccount(tx, targetId)).length
    : 0;

  const handleDelete = () => {
    if (!targetId) return;
    deleteAccount(account.id, targetId);
    onClose();
  };

  return (
    <Dialog title={`Delete "${account.name}"?`} onClose={onClose}>
      <div className="space-y-4 text-xs text-fg-muted leading-relaxed">
        <p>
          Nothing in it is lost. {transactionCount} transaction{transactionCount === 1 ? '' : 's'}
          {recurringCount > 0 && ` and ${recurringCount} recurring item${recurringCount === 1 ? '' : 's'}`} will move to
          the account you choose
          {account.openingBalance !== 0 &&
            `, along with the opening balance of ${formatCurrency(account.openingBalance, settings.currency)}`}
          . Your total balance stays the same.
        </p>
        <div>
          <label htmlFor="reassign-account" className={LABEL_CLASS}>Move everything to</label>
          <AccountSelect id="reassign-account" value={targetId} onChange={setTargetId} excludeId={account.id} />
        </div>
        {collapsing > 0 && (
          <p className="p-3 rounded-xl bg-warn-soft text-warn-text">
            {collapsing} transfer{collapsing === 1 ? '' : 's'} between these two accounts will be removed, because both
            sides will be the same account.
          </p>
        )}
        <p>Would you rather keep its history separate? Archive it instead.</p>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">
          Cancel
        </button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={!targetId}
          className="btn bg-expense hover:bg-expense-hover text-white"
        >
          Move and delete
        </button>
      </div>
    </Dialog>
  );
};
