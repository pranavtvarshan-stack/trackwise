import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { optionDot } from '../common/optionDot';
import { EntryType, PaymentMethod, RecurringTransaction } from '../../types';
import { MethodAccountFields } from '../common/MethodAccountFields';
import { alignPaymentMethod, defaultPaymentMethodFor, isCashMethod, methodFitsAccount } from '../../utils/accounts';
import { format } from 'date-fns';
import { normalizePaymentMethod } from '../../utils/formatters';

interface RecurringModalProps {
  isOpen: boolean;
  onClose: () => void;
  recurringToEdit?: RecurringTransaction | null;
}

export const RecurringModal: React.FC<RecurringModalProps> = ({
  isOpen,
  onClose,
  recurringToEdit,
}) => {
  const { categories, accounts, defaultAccount, addRecurring, updateRecurring, settings } = useExpense();

  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<EntryType>('expense');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [accountId, setAccountId] = useState('');
  const [wasCorrected, setWasCorrected] = useState(false);
  const [frequency, setFrequency] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const [nextDueDate, setNextDueDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const availableCategories = categories.filter(
    (c) => c.type === 'both' || c.type === type
  );

  const choosePair = (method: string, id: string) => {
    setPaymentMethod(method);
    setAccountId(id);
    setWasCorrected(false);
    setError('');
  };

  // Fill the form only when it opens. A background sync must not reset what is being typed.
  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setWasCorrected(false);
    if (recurringToEdit) {
      setAccountId(recurringToEdit.accountId);
      setTitle(recurringToEdit.title);
      setAmount(recurringToEdit.amount.toString());
      setType(recurringToEdit.type);
      setCategoryId(recurringToEdit.categoryId);
      // The account decides the balances, so if the pair does not fit, correct the method instead
      const savedMethod = normalizePaymentMethod(recurringToEdit.paymentMethod);
      const method = alignPaymentMethod(savedMethod, accounts.find((a) => a.id === recurringToEdit.accountId)?.type);
      setPaymentMethod(method);
      setWasCorrected(method !== savedMethod);
      setFrequency(recurringToEdit.frequency);
      setNextDueDate(recurringToEdit.nextDueDate);
      setNotes(recurringToEdit.notes || '');
    } else {
      setTitle('');
      setAmount('');
      setType('expense');
      setAccountId(defaultAccount?.id ?? '');
      setPaymentMethod(defaultPaymentMethodFor(defaultAccount?.type));
      setFrequency('monthly');
      setNextDueDate(format(new Date(), 'yyyy-MM-dd'));
      setNotes('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recurringToEdit, isOpen]);

  useEffect(() => {
    if (!categoryId || !availableCategories.some((c) => c.id === categoryId)) {
      if (availableCategories.length > 0) {
        setCategoryId(availableCategories[0].id);
      }
    }
  }, [type, availableCategories, categoryId]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount);
    if (!title.trim()) {
      setError('Please provide a name or subscription title.');
      return;
    }
    if (isNaN(numAmount) || numAmount <= 0) {
      setError('Amount must be greater than 0.');
      return;
    }
    if (!accountId) {
      setError('Please choose an account.');
      return;
    }
    const account = accounts.find((a) => a.id === accountId);
    if (!account || !methodFitsAccount(paymentMethod, account.type)) {
      setError(
        isCashMethod(paymentMethod)
          ? 'Cash payments need a cash account. Choose one, or change the payment method.'
          : 'Online payments cannot come from a cash account. Choose a bank, card or wallet account.'
      );
      return;
    }
    if (!categoryId) {
      setError('Please choose a category.');
      return;
    }

    if (recurringToEdit) {
      updateRecurring(recurringToEdit.id, {
        title: title.trim(),
        amount: numAmount,
        type,
        categoryId,
        accountId,
        paymentMethod,
        frequency,
        nextDueDate,
        notes: notes.trim(),
      });
    } else {
      addRecurring({
        title: title.trim(),
        amount: numAmount,
        type,
        categoryId,
        accountId,
        paymentMethod,
        frequency,
        nextDueDate,
        startDate: format(new Date(), 'yyyy-MM-dd'),
        active: true,
        notes: notes.trim(),
      });
    }

    onClose();
  };

  return (
    <div className="!m-0 fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 animate-scrim">
      <div role="dialog" aria-modal="true" aria-labelledby="recurringModal-title" className="animate-sheet bg-surface rounded-t-3xl sm:rounded-2xl shadow-overlay max-w-lg w-full max-h-[92dvh] sm:max-h-[88vh] flex flex-col overflow-hidden border border-line pb-safe sm:pb-0">
        <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-line">
          <h2 id="recurringModal-title" className="text-base sm:text-xl font-semibold text-fg">
            {recurringToEdit ? 'Edit Recurring / Subscription' : 'Add Recurring Payment / Income'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="icon-btn"
          >
            <X size={19} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="p-3 text-sm text-expense-text bg-expense-soft border border-expense-line rounded-xl">
              {error}
            </div>
          )}

          {/* Type Toggle */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              Type
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-muted rounded-xl">
              <button
                type="button"
                onClick={() => setType('expense')}
                className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
                  type === 'expense'
                    ? 'bg-expense text-white'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                Recurring Bill (-)
              </button>
              <button
                type="button"
                onClick={() => setType('income')}
                className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
                  type === 'income'
                    ? 'bg-income text-white'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                Recurring Income (+)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              Title / Subscription Name *
            </label>
            <input
              type="text"
              placeholder="e.g. Netflix, Rent, Gym, Cloud Hosting"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
                Amount ({settings.currency.symbol}) *
              </label>
              <input
                type="number"
                step="any"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
                Frequency *
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RecurringTransaction['frequency'])}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
                Category *
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
              >
                {availableCategories.map((c) => (
                  <option key={c.id} value={c.id} style={optionDot(c.color)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
                Next Due Date *
              </label>
              <input
                type="date"
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                required
              />
            </div>
          </div>

          <MethodAccountFields
            idPrefix="rec"
            paymentMethod={paymentMethod}
            accountId={accountId}
            onChange={choosePair}
            wasCorrected={wasCorrected}
          />

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              Notes
            </label>
            <input
              type="text"
              placeholder="e.g. Account number, contract expiration date"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-line">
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
              {recurringToEdit ? 'Save Changes' : 'Add Subscription'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
