import React, { useState } from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { Transaction } from '../../types';
import { categoryFitsType, hasTag, normalizeTag, sharedCategoryType } from '../../utils/bulkActions';
import { FundsGate } from '../common/FundsGate';
import { Dialog } from '../common/Dialog';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';
import { optionDot } from '../common/optionDot';

interface BulkDialogProps {
  transactions: Transaction[];
  onClose: () => void;
  onDone: (message: string) => void;
}

export const countOf = (n: number) => `${n} transaction${n === 1 ? '' : 's'}`;
const idsOf = (transactions: Transaction[]) => new Set(transactions.map((tx) => tx.id));

const Actions: React.FC<{ label: string; disabled?: boolean; danger?: boolean; onCancel: () => void }> = ({
  label,
  disabled,
  danger,
  onCancel,
}) => (
  <div className="flex justify-end gap-2">
    <button type="button" onClick={onCancel} className="btn text-fg-muted hover:text-fg hover:bg-muted">
      Cancel
    </button>
    <button
      type="submit"
      disabled={disabled}
      className={danger ? 'btn bg-expense hover:bg-expense-hover text-white' : 'btn btn-primary'}
    >
      {label}
    </button>
  </div>
);

export const ChangeCategoryDialog: React.FC<BulkDialogProps> = ({ transactions, onClose, onDone }) => {
  const { categories, changeCategoryOf } = useExpense();
  const [categoryId, setCategoryId] = useState('');

  const type = sharedCategoryType(transactions);
  const options = type ? categories.filter((c) => categoryFitsType(c, type)) : [];
  const category = options.find((c) => c.id === categoryId);
  const toChange = category ? transactions.filter((tx) => tx.categoryId !== category.id || tx.splits) : [];
  const unchanged = transactions.length - toChange.length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!category || toChange.length === 0) return;
    changeCategoryOf(idsOf(toChange), category.id);
    onDone(`Changed ${countOf(toChange.length)} to ${category.name}.`);
  };

  return (
    <Dialog title={`Change category of ${countOf(transactions.length)}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="bulk-category" className={LABEL_CLASS}>New category</label>
          <select
            id="bulk-category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={`${FIELD_CLASS} cursor-pointer`}
          >
            <option value="" disabled>
              Choose a category
            </option>
            {options.map((c) => (
              <option key={c.id} value={c.id} style={optionDot(c.color)}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        {category && unchanged > 0 && (
          <p className="text-xs text-fg-muted">
            {countOf(unchanged)} already in {category.name} will not change.
          </p>
        )}
        <Actions label="Change" disabled={toChange.length === 0} onCancel={onClose} />
      </form>
    </Dialog>
  );
};

export const AddTagDialog: React.FC<BulkDialogProps> = ({ transactions, onClose, onDone }) => {
  const { addTagTo } = useExpense();
  const [input, setInput] = useState('');

  const tag = normalizeTag(input);
  const toChange = tag ? transactions.filter((tx) => !hasTag(tx, tag)) : [];
  const unchanged = transactions.length - toChange.length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (toChange.length === 0) return;
    addTagTo(idsOf(toChange), tag);
    onDone(`Added the tag "${tag}" to ${countOf(toChange.length)}.`);
  };

  return (
    <Dialog title={`Add a tag to ${countOf(transactions.length)}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="bulk-tag" className={LABEL_CLASS}>Tag</label>
          <input
            id="bulk-tag"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. vacation"
            autoComplete="off"
            autoFocus
            className={FIELD_CLASS}
          />
        </div>
        <p className="text-xs text-fg-muted">
          {tag && unchanged > 0
            ? `${countOf(unchanged)} already with this tag will not change.`
            : 'Existing tags are kept.'}
        </p>
        <Actions label="Add tag" disabled={toChange.length === 0} onCancel={onClose} />
      </form>
    </Dialog>
  );
};

export const DeleteSelectedDialog: React.FC<Omit<BulkDialogProps, 'onDone'> & { onDone: () => void }> = ({
  transactions,
  onClose,
  onDone,
}) => {
  const { deleteTransactions } = useExpense();
  const [isChecking, setIsChecking] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsChecking(true);
  };

  if (isChecking) {
    const ids = idsOf(transactions);
    return (
      <FundsGate
        change={(txs) => txs.filter((tx) => !ids.has(tx.id))}
        kinds={['short']}
        onReady={() => {
          deleteTransactions(ids);
          onDone();
        }}
        onClose={onClose}
      />
    );
  }

  return (
    <Dialog title={`Delete ${countOf(transactions.length)}?`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-fg-muted">
          Account balances will change to match. You can undo this for 10 seconds afterwards.
        </p>
        <Actions label="Delete" danger onCancel={onClose} />
      </form>
    </Dialog>
  );
};
