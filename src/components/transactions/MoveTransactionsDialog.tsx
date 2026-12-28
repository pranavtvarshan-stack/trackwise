import React, { useState } from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { Transaction } from '../../types';
import { isUsableAccount, methodFitsAccount } from '../../utils/accounts';
import { AccountSelect } from '../common/AccountSelect';
import { Dialog } from '../common/Dialog';
import { LABEL_CLASS } from '../common/formStyles';

interface MoveTransactionsDialogProps {
  transactions: Transaction[];
  onClose: () => void;
  onMoved: (message: string) => void;
}

const count = (n: number) => `${n} transaction${n === 1 ? '' : 's'}`;

export const MoveTransactionsDialog: React.FC<MoveTransactionsDialogProps> = ({ transactions, onClose, onMoved }) => {
  const { accounts, moveToAccount } = useExpense();
  const [targetId, setTargetId] = useState('');

  const sources = new Set(transactions.map((tx) => tx.accountId));
  // When everything is in one account, moving it there again makes no sense
  const excludeId = sources.size === 1 ? transactions[0].accountId : undefined;
  const hasTarget = accounts.some((a) => isUsableAccount(a) && a.id !== excludeId);
  const target = accounts.find((a) => a.id === targetId);
  const toMove = target ? transactions.filter((tx) => tx.accountId !== target.id) : [];
  const methodChanges = target ? toMove.filter((tx) => !methodFitsAccount(tx.paymentMethod, target.type)).length : 0;

  const move = () => {
    if (!target) return;
    moveToAccount(new Set(toMove.map((tx) => tx.id)), target.id);
    onMoved(`Moved ${count(toMove.length)} to ${target.name}.`);
  };

  return (
    <Dialog title={`Move ${count(transactions.length)}`} onClose={onClose}>
      {hasTarget ? (
        <div>
          <label htmlFor="move-target" className={LABEL_CLASS}>Move to account</label>
          <AccountSelect id="move-target" value={targetId} onChange={setTargetId} excludeId={excludeId} />
        </div>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          You have no other account to move these to. Add one on the Accounts page first.
        </p>
      )}
      {target && (
        <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
          <p>Account balances will change to match. Your combined total stays the same.</p>
          {toMove.length < transactions.length && (
            <p>{count(transactions.length - toMove.length)} already in {target.name} will not change.</p>
          )}
          {methodChanges > 0 && (
            <p>
              The payment method of {count(methodChanges)} will change to{' '}
              {target.type === 'cash' ? 'Liquid Cash' : 'UPI / Online'} to match the account.
            </p>
          )}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={move}
          disabled={toMove.length === 0}
          className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 rounded-xl transition"
        >
          Move
        </button>
      </div>
    </Dialog>
  );
};
