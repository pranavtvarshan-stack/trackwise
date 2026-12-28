import React, { useState, useEffect } from 'react';
import { DateField } from '../common/DateField';
import { X } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { optionDot } from '../common/optionDot';
import { PaymentMethod, RecurringTransaction, TransactionType } from '../../types';
import { AccountSelect } from '../common/AccountSelect';
import { useEscape } from '../common/useEscape';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';
import { MethodAccountFields } from '../common/MethodAccountFields';
import { alignPaymentMethod, defaultPaymentMethodFor, isCashMethod, methodFitsAccount } from '../../utils/accounts';
import { format } from 'date-fns';
import { formatCurrency, formatDate, normalizePaymentMethod } from '../../utils/formatters';
import { remainingPayments } from '../../utils/recurring';

const MAX_PAYMENTS = 600;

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
  const [type, setType] = useState<TransactionType>('expense');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [accountId, setAccountId] = useState('');
  const [transferToAccountId, setTransferToAccountId] = useState('');
  const [wasCorrected, setWasCorrected] = useState(false);
  const [frequency, setFrequency] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const [nextDueDate, setNextDueDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [ending, setEnding] = useState<'never' | 'date' | 'count'>('never');
  const [endDate, setEndDate] = useState('');
  const [paymentsLeft, setPaymentsLeft] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  useEscape(onClose, isOpen);

  const availableCategories = categories.filter(
    (c) => c.type === 'both' || c.type === type
  );

  const choosePair = (method: string, id: string) => {
    setPaymentMethod(method);
    setAccountId(id);
    setWasCorrected(false);
    setError('');
  };

  const accountType = (id: string) => accounts.find((a) => a.id === id)?.type;

  // A transfer can leave any account, so a pair that was fine there may not fit a bill
  const chooseType = (next: TransactionType) => {
    setType(next);
    setError('');
    if (next !== 'transfer') setPaymentMethod(alignPaymentMethod(paymentMethod, accountType(accountId)));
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
      const method = alignPaymentMethod(savedMethod, accountType(recurringToEdit.accountId));
      setPaymentMethod(method);
      setWasCorrected(recurringToEdit.type !== 'transfer' && method !== savedMethod);
      setTransferToAccountId(recurringToEdit.transferToAccountId ?? '');
      setFrequency(recurringToEdit.frequency);
      setNextDueDate(recurringToEdit.nextDueDate);
      setEnding(recurringToEdit.paymentsLeft !== undefined ? 'count' : recurringToEdit.endDate ? 'date' : 'never');
      setEndDate(recurringToEdit.endDate ?? '');
      setPaymentsLeft(recurringToEdit.paymentsLeft?.toString() ?? '');
      setNotes(recurringToEdit.notes || '');
    } else {
      setTitle('');
      setAmount('');
      setType('expense');
      setTransferToAccountId('');
      setAccountId(defaultAccount?.id ?? '');
      setPaymentMethod(defaultPaymentMethodFor(defaultAccount?.type));
      setFrequency('monthly');
      setNextDueDate(format(new Date(), 'yyyy-MM-dd'));
      setEnding('never');
      setEndDate('');
      setPaymentsLeft('');
      setNotes('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recurringToEdit, isOpen]);

  useEffect(() => {
    if (type === 'transfer') return;
    if (!categoryId || !availableCategories.some((c) => c.id === categoryId)) {
      if (availableCategories.length > 0) {
        setCategoryId(availableCategories[0].id);
      }
    }
  }, [type, availableCategories, categoryId]);

  if (!isOpen) return null;

  const sameDue = recurringToEdit?.nextDueDate === nextDueDate && recurringToEdit.frequency === frequency;
  const schedule = {
    nextDueDate,
    frequency,
    billDay: sameDue ? recurringToEdit?.billDay : undefined,
    endDate: ending === 'date' && endDate ? endDate : undefined,
    paymentsLeft: ending === 'count' && /^\d+$/.test(paymentsLeft) ? Number(paymentsLeft) : undefined,
  };
  const left = remainingPayments(schedule);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount);
    const isTransfer = type === 'transfer';
    if (!title.trim()) {
      setError('Please provide a name or subscription title.');
      return;
    }
    if (isNaN(numAmount) || numAmount <= 0) {
      setError('Amount must be greater than 0.');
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
    // An item that is already finished can still have its other details edited
    const sameEnd =
      sameDue && recurringToEdit?.endDate === schedule.endDate && recurringToEdit?.paymentsLeft === schedule.paymentsLeft;
    if (ending === 'date' && !sameEnd && (!endDate || endDate < nextDueDate)) {
      setError(endDate ? 'The end date must be on or after the next due date.' : 'Please choose an end date.');
      return;
    }
    if (ending === 'count' && !(sameEnd && schedule.paymentsLeft === 0) && !(Number(paymentsLeft) >= 1 && Number(paymentsLeft) <= MAX_PAYMENTS && schedule.paymentsLeft)) {
      setError(`Enter how many payments are left, from 1 to ${MAX_PAYMENTS}.`);
      return;
    }

    const values = {
      title: title.trim(),
      amount: numAmount,
      type,
      categoryId: isTransfer ? '' : categoryId,
      accountId,
      transferToAccountId: isTransfer ? transferToAccountId : undefined,
      paymentMethod,
      ...schedule,
      notes: notes.trim(),
    };
    if (recurringToEdit) updateRecurring(recurringToEdit.id, values);
    else addRecurring({ ...values, startDate: format(new Date(), 'yyyy-MM-dd'), active: true });

    onClose();
  };

  return (
    <div className="!m-0 fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 animate-scrim">
      <div role="dialog" aria-modal="true" aria-labelledby="recurringModal-title" className="animate-sheet bg-surface rounded-t-3xl sm:rounded-2xl shadow-overlay max-w-lg w-full max-h-[92dvh] sm:max-h-[88vh] flex flex-col overflow-hidden border border-line pb-safe sm:pb-0">
        <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-line">
          <h2 id="recurringModal-title" className="text-base sm:text-xl font-semibold text-fg">
            {recurringToEdit ? 'Edit Recurring / Subscription' : 'Add Recurring Item'}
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
            <div role="alert" className="p-3 text-sm text-expense-text bg-expense-soft border border-expense-line rounded-xl">
              {error}
            </div>
          )}

          {/* Type Toggle */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              Type
            </label>
            <div className="grid grid-cols-3 gap-2 p-1 bg-muted rounded-xl">
              {(
                [
                  ['expense', 'Bill (-)', 'bg-expense'],
                  ['income', 'Income (+)', 'bg-income'],
                  ['transfer', 'Transfer', 'bg-accent'],
                ] as const
              ).map(([value, label, tone]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => chooseType(value)}
                  aria-pressed={type === value}
                  className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
                    type === value ? `${tone} text-white` : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              Title / Subscription Name *
            </label>
            <input
              type="text"
              placeholder={type === 'transfer' ? 'e.g. SIP, recurring deposit, card autopay' : 'e.g. Netflix, Rent, Gym, Cloud Hosting'}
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
                {availableCategories.map((c) => (
                  <option key={c.id} value={c.id} style={optionDot(c.color)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            )}

            <div className={type === 'transfer' ? 'col-span-2' : ''}>
              <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
                Next Due Date *
              </label>
              <DateField label="Next due date" value={nextDueDate} onChange={setNextDueDate} />
            </div>
          </div>

          <div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className={ending === 'never' ? 'sm:col-span-2' : ''}>
                <label htmlFor="rec-ends" className={LABEL_CLASS}>Ends</label>
                <select
                  id="rec-ends"
                  value={ending}
                  onChange={(e) => {
                    setEnding(e.target.value as typeof ending);
                    setError('');
                  }}
                  className={FIELD_CLASS}
                >
                  <option value="never">Never</option>
                  <option value="count">After some payments</option>
                  <option value="date">On a date</option>
                </select>
              </div>
              {ending === 'count' && (
                <div>
                  <label htmlFor="rec-left" className={LABEL_CLASS}>Payments left *</label>
                  <input
                    id="rec-left"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={MAX_PAYMENTS}
                    step={1}
                    placeholder="e.g. 12"
                    value={paymentsLeft}
                    onChange={(e) => {
                      setPaymentsLeft(e.target.value);
                      setError('');
                    }}
                    className={FIELD_CLASS}
                  />
                </div>
              )}
              {ending === 'date' && (
                <div>
                  <label htmlFor="rec-end-date" className={LABEL_CLASS}>End date *</label>
                  <DateField
                    id="rec-end-date"
                    label="End date"
                    value={endDate}
                    onChange={(value) => {
                      setEndDate(value);
                      setError('');
                    }}
                  />
                </div>
              )}
            </div>
            <p role="status" className="mt-1.5 text-xs text-fg-muted">
              {left
                ? `${left.count} payment${left.count === 1 ? '' : 's'}, the last on ${formatDate(left.last)}.${
                    parseFloat(amount) > 0 ? ` ${formatCurrency(left.count * parseFloat(amount), settings.currency, settings.showDecimals)} in total.` : ''
                  }`
                : ending === 'never' && 'For a loan or EMI, choose when it ends.'}
            </p>
          </div>

          {type === 'transfer' ? (
            <div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="rec-from" className={LABEL_CLASS}>From account *</label>
                  <AccountSelect
                    id="rec-from"
                    value={accountId}
                    onChange={(id) => choosePair(alignPaymentMethod(paymentMethod, accountType(id)), id)}
                  />
                </div>
                <div>
                  <label htmlFor="rec-to" className={LABEL_CLASS}>To account *</label>
                  <AccountSelect
                    id="rec-to"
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
                For SIPs, deposits and card payments. It does not count as income or an expense.
              </p>
            </div>
          ) : (
          <MethodAccountFields
            idPrefix="rec"
            paymentMethod={paymentMethod}
            accountId={accountId}
            onChange={choosePair}
            wasCorrected={wasCorrected}
          />
          )}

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
              {recurringToEdit ? 'Save Changes' : 'Add'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
