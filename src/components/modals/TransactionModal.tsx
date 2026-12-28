import React, { useState, useEffect } from 'react';
import { X, Upload, Trash2, Plus, Tag as TagIcon } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { optionDot } from '../common/optionDot';
import { PaymentMethod, Transaction, TransactionType } from '../../types';
import { AccountSelect } from '../common/AccountSelect';
import { MethodAccountFields } from '../common/MethodAccountFields';
import {
  alignPaymentMethod,
  defaultPaymentMethodFor,
  isCashMethod,
  isUsableAccount,
  methodFitsAccount,
} from '../../utils/accounts';
import { LABEL_CLASS } from '../common/formStyles';
import { format } from 'date-fns';
import { normalizePaymentMethod } from '../../utils/formatters';

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactionToEdit?: Transaction | null;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  onClose,
  transactionToEdit,
}) => {
  const { categories, accounts, defaultAccount, filters, addTransaction, updateTransaction, settings } = useExpense();

  const [type, setType] = useState<TransactionType>('expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [accountId, setAccountId] = useState('');
  const [wasCorrected, setWasCorrected] = useState(false);
  const [transferToAccountId, setTransferToAccountId] = useState('');
  const [notes, setNotes] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | undefined>(undefined);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [error, setError] = useState('');

  // Filter categories by selected type
  const availableCategories = categories.filter(
    (c) => c.type === 'both' || c.type === type
  );

  const accountType = (id: string) => accounts.find((a) => a.id === id)?.type;

  const choosePair = (method: string, id: string) => {
    setPaymentMethod(method);
    setAccountId(id);
    setWasCorrected(false);
    setError('');
  };

  // A transfer can leave any account, so a pair that was fine there may not fit an expense
  const chooseType = (next: TransactionType) => {
    setType(next);
    setError('');
    if (next !== 'transfer') setPaymentMethod(alignPaymentMethod(paymentMethod, accountType(accountId)));
  };

  // Fill the form only when it opens. A background sync must not reset what is being typed.
  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setTagInput('');
    setWasCorrected(false);
    if (transactionToEdit) {
      setType(transactionToEdit.type);
      setTitle(transactionToEdit.title);
      setAmount(transactionToEdit.amount.toString());
      setCategoryId(transactionToEdit.categoryId);
      setDate(transactionToEdit.date);
      // The account decides the balances, so if the pair does not fit, correct the method instead
      const savedMethod = normalizePaymentMethod(transactionToEdit.paymentMethod);
      const method =
        transactionToEdit.type === 'transfer'
          ? savedMethod
          : alignPaymentMethod(savedMethod, accountType(transactionToEdit.accountId));
      setPaymentMethod(method);
      setWasCorrected(method !== savedMethod);
      setAccountId(transactionToEdit.accountId);
      setTransferToAccountId(transactionToEdit.transferToAccountId ?? '');
      setNotes(transactionToEdit.notes || '');
      setReceiptUrl(transactionToEdit.receiptUrl);
      setTags(transactionToEdit.tags || []);
    } else {
      setType('expense');
      setTitle('');
      setAmount('');
      setDate(format(new Date(), 'yyyy-MM-dd'));
      // Start with the account being viewed, if there is one
      const account = accounts.find((a) => a.id === filters.accountId && isUsableAccount(a)) ?? defaultAccount;
      setAccountId(account?.id ?? '');
      setTransferToAccountId('');
      setPaymentMethod(defaultPaymentMethodFor(account?.type));
      setNotes('');
      setReceiptUrl(undefined);
      setTags([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactionToEdit, isOpen]);

  // Set default category when type changes if current category isn't matching
  useEffect(() => {
    if (type === 'transfer') return;
    if (!categoryId || !availableCategories.some((c) => c.id === categoryId)) {
      if (availableCategories.length > 0) {
        setCategoryId(availableCategories[0].id);
      }
    }
  }, [type, availableCategories, categoryId]);

  if (!isOpen) return null;

  const handleAddTag = () => {
    const trimmed = tagInput.trim().toLowerCase();
    if (trimmed && !tags.includes(trimmed)) {
      setTags([...tags, trimmed]);
      setTagInput('');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        setError('Image file must be under 2MB.');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setReceiptUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount);
    const isTransfer = type === 'transfer';
    if (!title.trim() && !isTransfer) {
      setError('Please provide a title or description.');
      return;
    }
    if (isNaN(numAmount) || numAmount <= 0) {
      setError('Please enter a valid amount greater than 0.');
      return;
    }
    if (!accountId) {
      setError(isTransfer ? 'Please choose the account the money leaves.' : 'Please choose an account.');
      return;
    }
    if (isTransfer && (!transferToAccountId || transferToAccountId === accountId)) {
      setError('Please choose a different account for the money to go to.');
      return;
    }
    const account = accounts.find((a) => a.id === accountId);
    if (!isTransfer && (!account || !methodFitsAccount(paymentMethod, account.type))) {
      setError(
        isCashMethod(paymentMethod)
          ? 'Cash payments need a cash account. Choose one, or change the payment method.'
          : 'Online payments cannot come from a cash account. Choose a bank, card or wallet account.'
      );
      return;
    }
    if (!isTransfer && !categoryId) {
      setError('Please choose a category.');
      return;
    }

    const values = {
      title: title.trim() || 'Transfer',
      amount: numAmount,
      type,
      categoryId: isTransfer ? '' : categoryId,
      date,
      accountId,
      transferToAccountId: isTransfer ? transferToAccountId : undefined,
      paymentMethod,
      notes: notes.trim(),
      receiptUrl,
      tags,
    };
    if (transactionToEdit) updateTransaction(transactionToEdit.id, values);
    else addTransaction(values);

    onClose();
  };

  return (
    <div className="!m-0 fixed inset-0 z-50 flex items-end sm:items-stretch justify-end bg-black/50 animate-scrim">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-modal-title"
        className="animate-panel w-full sm:max-w-lg max-h-[92dvh] sm:max-h-none flex flex-col overflow-hidden bg-surface rounded-t-3xl sm:rounded-none sm:border-l border-line shadow-overlay"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-line">
          <h2 id="tx-modal-title" className="text-lg font-semibold text-fg">
            {transactionToEdit ? 'Edit Transaction' : 'Add New Transaction'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="icon-btn"
          >
            <X size={19} />
          </button>
        </div>

        {/* The fields scroll. The buttons below stay in view. */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5">
          {error && (
            <div role="alert" className="p-3 text-sm text-expense-text bg-expense-soft border border-expense-line rounded-xl">
              {error}
            </div>
          )}

          {/* Type Toggle: Expense / Income / Transfer */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              Transaction Type
            </label>
            <div className="grid grid-cols-3 gap-2 p-1 bg-muted rounded-xl">
              <button
                type="button"
                onClick={() => chooseType('expense')}
                className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
                  type === 'expense'
                    ? 'bg-expense text-white'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                Expense (-)
              </button>
              <button
                type="button"
                onClick={() => chooseType('income')}
                className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
                  type === 'income'
                    ? 'bg-income text-white'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                Income (+)
              </button>
              <button
                type="button"
                onClick={() => chooseType('transfer')}
                className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
                  type === 'transfer'
                    ? 'bg-accent text-white'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                Transfer
              </button>
            </div>
          </div>

          {/* Amount & Title */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
                Amount ({settings.currency.symbol}) *
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-subtle font-semibold">
                  {settings.currency.symbol}
                </span>
                <input
                  type="number"
                  step="any"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setError('');
                  }}
                  className="w-full min-h-[44px] pl-9 pr-4 py-2 bg-surface border border-line-strong rounded-xl text-fg text-lg font-semibold outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
                Date *
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                required
              />
            </div>
          </div>

          {/* Title / Description */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              {type === 'transfer' ? 'Title (Optional)' : 'Title / Payee *'}
            </label>
            <input
              type="text"
              placeholder={type === 'transfer' ? 'e.g. ATM withdrawal, Card bill payment' : 'e.g. Grocery Store, Client Payment, Coffee'}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError('');
              }}
              className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
              required={type !== 'transfer'}
            />
          </div>

          {/* Category Dropdown */}
          {type !== 'transfer' && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
                Category *
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
              >
                {availableCategories.map((cat) => (
                  <option key={cat.id} value={cat.id} style={optionDot(cat.color)}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Accounts */}
          {type === 'transfer' ? (
            <div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="tx-from" className={LABEL_CLASS}>From account *</label>
                  <AccountSelect id="tx-from" value={accountId} onChange={(id) => choosePair(alignPaymentMethod(paymentMethod, accountType(id)), id)} />
                </div>
                <div>
                  <label htmlFor="tx-to" className={LABEL_CLASS}>To account *</label>
                  <AccountSelect
                    id="tx-to"
                    value={transferToAccountId === accountId ? '' : transferToAccountId}
                    onChange={(id) => {
                      setTransferToAccountId(id);
                      setError('');
                    }}
                    excludeId={accountId}
                  />
                </div>
              </div>
              <p className="mt-1.5 text-xs text-fg-muted">
                Moves money between your own accounts. It does not count as income or an expense.
              </p>
            </div>
          ) : (
            <MethodAccountFields
              idPrefix="tx"
              paymentMethod={paymentMethod}
              accountId={accountId}
              onChange={choosePair}
              wasCorrected={wasCorrected}
            />
          )}

          {/* Tags */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              Tags
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-muted text-fg text-xs font-medium rounded-full"
                >
                  <TagIcon size={12} className="text-fg-subtle" />
                  {tag}
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    aria-label={`Remove tag ${tag}`}
                    className="hover:text-expense-text px-1.5 -mr-1.5"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Add a tag and press Add"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
              />
              <button
                type="button"
                onClick={handleAddTag}
                className="btn btn-secondary min-h-[44px]"
              >
                Add
              </button>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              Notes (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="Add details, receipt items, or comments..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
            />
          </div>

          {/* Receipt Attachment */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              Receipt / Bill Image (Optional)
            </label>
            {receiptUrl ? (
              <div className="relative inline-block border border-line rounded-xl overflow-hidden p-1 bg-muted group">
                <img
                  src={receiptUrl}
                  alt="Receipt Preview"
                  className="w-32 h-24 object-cover rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setReceiptUrl(undefined)}
                  className="absolute top-2 right-2 p-1.5 bg-expense text-white rounded-lg opacity-90 hover:opacity-100 shadow transition-colors"
                  title="Remove receipt"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-line rounded-xl hover:border-accent cursor-pointer bg-muted hover:bg-accent-soft transition-colors">
                <Upload size={20} className="text-fg-subtle mb-1" />
                <span className="text-xs text-fg-muted font-medium">Click to upload receipt photo (Max 2MB)</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            )}
          </div>

          </div>

          <div className="border-t border-line pb-safe">
          <div className="px-4 sm:px-6 py-3 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="btn text-fg-muted hover:text-fg hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
            >
              {transactionToEdit ? 'Save Changes' : 'Add Transaction'}
            </button>
          </div>
          </div>
        </form>
      </div>
    </div>
  );
};

