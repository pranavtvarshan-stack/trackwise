import React, { useState, useEffect } from 'react';
import { X, Upload, Trash2, Plus, Tag as TagIcon } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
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
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl max-w-lg w-full max-h-[92dvh] sm:max-h-[88vh] flex flex-col overflow-hidden border border-slate-100 dark:border-slate-800 pb-safe sm:pb-0">
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-lg sm:text-xl font-bold text-slate-800 dark:text-white">
            {transactionToEdit ? 'Edit Transaction' : 'Add New Transaction'}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 sm:p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X size={19} />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5 flex-1">
          {error && (
            <div className="p-3 text-sm text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900/60 rounded-xl">
              {error}
            </div>
          )}

          {/* Type Toggle: Expense / Income / Transfer */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Transaction Type
            </label>
            <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => chooseType('expense')}
                className={`py-2 text-sm font-semibold rounded-lg transition-all ${
                  type === 'expense'
                    ? 'bg-rose-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Expense (-)
              </button>
              <button
                type="button"
                onClick={() => chooseType('income')}
                className={`py-2 text-sm font-semibold rounded-lg transition-all ${
                  type === 'income'
                    ? 'bg-emerald-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Income (+)
              </button>
              <button
                type="button"
                onClick={() => chooseType('transfer')}
                className={`py-2 text-sm font-semibold rounded-lg transition-all ${
                  type === 'transfer'
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Transfer
              </button>
            </div>
          </div>

          {/* Amount & Title */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Amount ({settings.currency.symbol}) *
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 font-bold">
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
                  className="w-full pl-9 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 dark:text-white font-semibold text-lg outline-none transition"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Date *
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 dark:text-white text-sm outline-none transition font-medium"
                required
              />
            </div>
          </div>

          {/* Title / Description */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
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
              className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 dark:text-white text-sm outline-none transition font-medium"
              required={type !== 'transfer'}
            />
          </div>

          {/* Category Dropdown */}
          {type !== 'transfer' && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Category *
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 dark:text-white text-sm outline-none transition font-medium cursor-pointer"
              >
                {availableCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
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
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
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
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Tags
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-full"
                >
                  <TagIcon size={12} className="text-slate-400 dark:text-slate-500" />
                  {tag}
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    className="hover:text-rose-500 ml-0.5"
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
                className="flex-1 px-3.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl text-xs outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={handleAddTag}
                className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-xl transition"
              >
                Add
              </button>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Notes (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="Add details, receipt items, or comments..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 dark:text-white text-xs outline-none transition"
            />
          </div>

          {/* Receipt Attachment */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Receipt / Bill Image (Optional)
            </label>
            {receiptUrl ? (
              <div className="relative inline-block border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden p-1 bg-slate-50 dark:bg-slate-800 group">
                <img
                  src={receiptUrl}
                  alt="Receipt Preview"
                  className="w-32 h-24 object-cover rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setReceiptUrl(undefined)}
                  className="absolute top-2 right-2 p-1.5 bg-rose-600 text-white rounded-lg opacity-90 hover:opacity-100 shadow transition"
                  title="Remove receipt"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl hover:border-indigo-400 cursor-pointer bg-slate-50/50 dark:bg-slate-800/40 hover:bg-indigo-50/20 dark:hover:bg-indigo-950/20 transition">
                <Upload size={20} className="text-slate-400 dark:text-slate-500 mb-1" />
                <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Click to upload receipt photo (Max 2MB)</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {/* Footer Submit Buttons */}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md shadow-indigo-200 dark:shadow-none hover:shadow-lg transition"
            >
              {transactionToEdit ? 'Save Changes' : 'Add Transaction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

