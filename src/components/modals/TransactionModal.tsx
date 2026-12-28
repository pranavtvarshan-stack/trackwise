import React, { useState, useEffect, useMemo } from 'react';
import { DateField } from '../common/DateField';
import { ChevronDown, X, Zap, Upload, Trash2, Tag as TagIcon } from 'lucide-react';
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
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';
import { FundsGate } from '../common/FundsGate';
import { format } from 'date-fns';
import { formatCurrency, normalizePaymentMethod, roundMoney } from '../../utils/formatters';
import { ownAmount, settlements, validSplits } from '../../utils/shares';
import { OwedFields, OwedRow, rowTotal, SplitFields, SplitRow } from './ShareFields';
import { QuickEntry } from '../../utils/quickEntryParser';
import { QuickEntryTab } from './QuickEntryTab';
import { NewTransaction, TransactionDraft } from '../../utils/duplicate';

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactionToEdit?: Transaction | null;
  /** Starting values for a new transaction. */
  draft?: TransactionDraft | null;
}

const newShareId = (): string => `owed_${crypto.randomUUID?.() ?? `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`}`;

type AddTab = 'quick' | 'manual';
const TAB_KEY = 'trackwise_add_tab';
const TABS: { id: AddTab; label: string }[] = [
  { id: 'quick', label: 'Quick' },
  { id: 'manual', label: 'Manual' },
];

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  onClose,
  transactionToEdit,
  draft,
}) => {
  const { categories, accounts, goals, goalFunds, transactions, defaultAccount, filters, addTransaction, updateTransaction, settings } = useExpense();

  const [type, setType] = useState<TransactionType>('expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [accountId, setAccountId] = useState('');
  const [wasCorrected, setWasCorrected] = useState(false);
  const [transferToAccountId, setTransferToAccountId] = useState('');
  const [isSplit, setIsSplit] = useState(false);
  const [splitRows, setSplitRows] = useState<SplitRow[]>([]);
  const [owedRows, setOwedRows] = useState<OwedRow[]>([]);
  const [goalId, setGoalId] = useState('');
  const [goalOut, setGoalOut] = useState(false);
  const [loan, setLoan] = useState('');
  /** Checked against the balances before it is saved. */
  const [pending, setPending] = useState<NewTransaction | null>(null);
  const [notes, setNotes] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | undefined>(undefined);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [tab, setTab] = useState<AddTab>('manual');
  const [quickText, setQuickText] = useState('');
  const [quickEntry, setQuickEntry] = useState<QuickEntry | null>(null);
  /** Quick and Manual are two ways to fill in one new entry. A copy or an edit is already filled in. */
  const hasTabs = !transactionToEdit && !draft;
  const isQuick = hasTabs && tab === 'quick';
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
    if (next !== type) {
      setIsSplit(false);
      setGoalId('');
      setLoan('');
    }
    setError('');
    if (next !== 'transfer') setPaymentMethod(alignPaymentMethod(paymentMethod, accountType(accountId)));
  };

  // Categories for income and expenses differ, so a split cannot follow a change of type
  const toggleSplit = (on: boolean) => {
    setIsSplit(on);
    setError('');
    if (!on) return;
    const first = categoryId || availableCategories[0]?.id || '';
    const other = availableCategories.find((c) => c.id !== first)?.id ?? first;
    setSplitRows([
      { categoryId: first, amount: '' },
      { categoryId: other, amount: '' },
    ]);
  };

  const paidBack = useMemo(
    () =>
      new Map(
        (transactionToEdit?.owed ? settlements(transactions) : [])
          .filter((s) => s.tx.id === transactionToEdit?.id && s.paid > 0)
          .map((s) => [s.share.id, s.paid])
      ),
    [transactions, transactionToEdit]
  );

  // Start with the account being viewed, if there is one
  const startAccount = accounts.find((a) => a.id === filters.accountId && isUsableAccount(a)) ?? defaultAccount;

  // Fill the form only when it opens. A background sync must not reset what is being typed.
  useEffect(() => {
    if (!isOpen) return;
    setPending(null);
    setError('');
    setTagInput('');
    setTab(localStorage.getItem(TAB_KEY) === 'quick' ? 'quick' : 'manual');
    setQuickText('');
    setQuickEntry(null);
    setWasCorrected(false);
    const source: TransactionDraft = transactionToEdit ?? draft ?? {};
    const nextType = source.type ?? 'expense';
    const nextAccountId = source.accountId ?? startAccount?.id ?? '';
    // The account decides the balances, so if the pair does not fit, correct the method instead
    const savedMethod = source.paymentMethod
      ? normalizePaymentMethod(source.paymentMethod)
      : defaultPaymentMethodFor(accountType(nextAccountId));
    const method = nextType === 'transfer' ? savedMethod : alignPaymentMethod(savedMethod, accountType(nextAccountId));
    setType(nextType);
    setTitle(source.title ?? '');
    setAmount(source.amount?.toString() ?? '');
    if (source.categoryId !== undefined) setCategoryId(source.categoryId);
    setDate(source.date ?? format(new Date(), 'yyyy-MM-dd'));
    setPaymentMethod(method);
    setWasCorrected(method !== savedMethod);
    setAccountId(nextAccountId);
    setTransferToAccountId(source.transferToAccountId ?? '');
    const parts = source.splits && validSplits({ type: nextType, amount: source.amount ?? 0, splits: source.splits });
    setIsSplit(Boolean(parts));
    setSplitRows((parts ?? []).map((s) => ({ categoryId: s.categoryId, amount: String(s.amount) })));
    setOwedRows((source.owed ?? []).map((s) => ({ ...s, amount: String(s.amount) })));
    setGoalId(source.goalId ?? '');
    setGoalOut(Boolean(source.goalOut));
    setLoan(source.loan ?? '');
    setNotes(source.notes ?? '');
    setReceiptUrl(source.receiptUrl);
    setTags(source.tags ?? []);
    setShowMore(
      Boolean(
        source.owed?.length || source.loan || (source.goalId && nextType === 'expense') || source.tags?.length || source.notes || source.receiptUrl
      )
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactionToEdit, draft, isOpen]);

  // Set default category when type changes if current category isn't matching
  useEffect(() => {
    // Quick found no category. The user chooses it, rather than getting the first one unnoticed.
    if (type === 'transfer' || (!categoryId && quickEntry && !quickEntry.categoryId)) return;
    if (!categoryId || !availableCategories.some((c) => c.id === categoryId)) {
      if (availableCategories.length > 0) {
        setCategoryId(availableCategories[0].id);
      }
    }
  }, [type, availableCategories, categoryId, quickEntry]);

  if (!isOpen) return null;

  const goal = goals.find((g) => g.id === goalId);
  // Moving a goal's money may stay within one account, which only sets it apart
  const isGoalTransfer = type === 'transfer' && Boolean(goal);
  const ownPayment = transactionToEdit?.type === 'expense' && transactionToEdit.goalId === goalId ? ownAmount(transactionToEdit) : 0;
  const inGoal = goal ? roundMoney((goalFunds.get(goal.id)?.saved ?? 0) + ownPayment) : 0;
  const payingGoals = goals.filter((g) => g.id === goalId || (goalFunds.get(g.id)?.saved ?? 0) > 0);

  /** Shown on the closed section, so that nothing filled in is forgotten. */
  const filledIn = [
    type === 'expense' && owedRows.length > 0 && 'Split with others',
    type !== 'transfer' && loan.trim() && (type === 'income' ? `Borrowed from ${loan.trim()}` : `Repaid to ${loan.trim()}`),
    type === 'expense' && goal && `Paid from ${goal.name}`,
    tags.length > 0 && `${tags.length} tag${tags.length === 1 ? '' : 's'}`,
    notes.trim() && 'Notes',
    receiptUrl && 'Receipt',
  ].filter((item): item is string => Boolean(item));
  const moreHint = [
    { expense: 'Split with others, ', income: 'Borrowed money, ', transfer: '' }[type],
    type === 'expense' && payingGoals.length > 0 ? 'pay from a goal, ' : '',
    type === 'transfer' ? 'Tags, notes, receipt' : 'tags, notes, receipt',
  ].join('');

  const openManual = (fieldId?: string) => {
    setTab('manual');
    if (fieldId) requestAnimationFrame(() => document.getElementById(fieldId)?.focus());
  };

  const chooseTab = (next: AddTab) => {
    localStorage.setItem(TAB_KEY, next);
    setError('');
    setTab(next);
  };

  const fillFrom = (entry: QuickEntry) => {
    setError('');
    setWasCorrected(false);
    setType(entry.type);
    setAmount(entry.amount?.toString() ?? '');
    setTitle(entry.title ?? '');
    setDate(entry.date ?? format(new Date(), 'yyyy-MM-dd'));
    setPaymentMethod(entry.paymentMethod);
    setAccountId(entry.accountId ?? '');
    setTransferToAccountId(entry.transferToAccountId ?? '');
    setCategoryId(entry.categoryId ?? '');
    setIsSplit(false);
    setGoalId('');
    setLoan('');
  };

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

  /** Says what is wrong. From Quick it opens Manual, where every field can be corrected. */
  const refuse = (problem: string, fieldId?: string) => {
    if (isQuick) openManual(fieldId);
    setError(problem);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isQuick && !quickEntry) {
      setError('Type something first, like "250 lunch gpay".');
      return;
    }
    if (isQuick && quickEntry?.warning) {
      refuse(`${quickEntry.warning} Check the details before you save.`);
      return;
    }
    const numAmount = parseFloat(amount);
    const isTransfer = type === 'transfer';
    if (!title.trim() && !isTransfer) {
      refuse('Please provide a title or description.', 'tx-title');
      return;
    }
    if (isNaN(numAmount) || numAmount <= 0) {
      refuse('Please enter a valid amount greater than 0.', 'tx-amount');
      return;
    }
    if (!accountId) {
      refuse(isTransfer ? 'Please choose the account the money leaves.' : 'Please choose an account.');
      return;
    }
    if (isTransfer && (!transferToAccountId || (transferToAccountId === accountId && !isGoalTransfer))) {
      refuse('Please choose a different account for the money to go to.');
      return;
    }
    const account = accounts.find((a) => a.id === accountId);
    if (!isTransfer && (!account || !methodFitsAccount(paymentMethod, account.type))) {
      refuse(
        isCashMethod(paymentMethod)
          ? 'Cash payments need a cash account. Choose one, or change the payment method.'
          : 'Online payments cannot come from a cash account. Choose a bank, card or wallet account.'
      );
      return;
    }
    if (!isTransfer && !isSplit && !categoryId) {
      if (isQuick) {
        setError('Choose a category first.');
        document.getElementById('quick-category')?.focus();
        return;
      }
      refuse('Please choose a category.');
      return;
    }
    const splits = !isTransfer && isSplit ? splitRows.map((r) => ({ ...r, amount: roundMoney(parseFloat(r.amount)) })) : undefined;
    if (splits) {
      if (splits.some((s) => !(s.amount > 0) || !availableCategories.some((c) => c.id === s.categoryId))) {
        refuse('Give each part of the split a category and an amount above 0.');
        return;
      }
      if (rowTotal(splitRows) !== roundMoney(numAmount)) {
        refuse('The split must add up to the full amount.');
        return;
      }
    }
    const owed = type === 'expense' ? owedRows.map((r) => ({ id: r.id, person: r.person.trim(), amount: roundMoney(parseFloat(r.amount)) })) : [];
    if (owed.some((s) => !s.person || !(s.amount > 0))) {
      setShowMore(true);
      refuse('Give each person who owes you a name and an amount above 0.');
      return;
    }
    if (rowTotal(owedRows) > numAmount && owed.length > 0) {
      setShowMore(true);
      refuse('Others cannot owe you more than the full amount.');
      return;
    }

    const values: NewTransaction = {
      title: title.trim() || 'Transfer',
      amount: numAmount,
      type,
      // Older versions of the app show only this one
      categoryId: isTransfer ? '' : splits ? splits[0].categoryId : categoryId,
      splits,
      owed: owed.length > 0 ? owed : undefined,
      date,
      accountId,
      transferToAccountId: isTransfer ? transferToAccountId : undefined,
      paymentMethod,
      notes: notes.trim(),
      receiptUrl,
      tags,
      loan: (!isTransfer && loan.trim()) || undefined,
      goalId: goal && type !== 'income' ? goal.id : undefined,
      goalOut: (isGoalTransfer && goalOut) || undefined,
    };
    setPending(values);
  };

  /** How the ledger looks once this is saved. */
  const applied = (values: NewTransaction, txs: Transaction[]): Transaction[] =>
    transactionToEdit
      ? txs.map((t) => (t.id === transactionToEdit.id ? { ...t, ...values } : t))
      : [{ ...values, id: 'new', createdAt: '' }, ...txs];

  const commit = (values: NewTransaction) => {
    setPending(null);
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

        {hasTabs && (
          <div role="group" aria-label="How to add it" className="mx-4 sm:mx-6 mt-4 grid grid-cols-2 gap-1 p-1 rounded-full bg-muted">
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => chooseTab(id)}
                aria-pressed={tab === id}
                className={`min-h-[40px] rounded-full flex items-center justify-center gap-1.5 text-sm font-semibold transition-colors ${
                  tab === id ? 'bg-hero text-hero-fg' : 'text-fg-muted hover:text-fg'
                }`}
              >
                {id === 'quick' && <Zap size={15} aria-hidden="true" />}
                {label}
              </button>
            ))}
          </div>
        )}

        {/* The fields scroll. The buttons below stay in view. */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
          {error && (
            <div role="alert" className="p-3 text-sm text-expense-text bg-expense-soft border border-expense-line rounded-xl">
              {error}
            </div>
          )}

          {isQuick && (
            <QuickEntryTab
              text={quickText}
              entry={quickEntry}
              onRead={(text, entry) => {
                setQuickText(text);
                setQuickEntry(entry);
                setError('');
                // A category chosen by hand stays while the rest of the text is being typed
                const isStillUnknown = quickEntry && !quickEntry.categoryId && entry?.type === type;
                if (entry) fillFrom({ ...entry, categoryId: entry.categoryId || (isStillUnknown ? categoryId : undefined) });
                // Nothing of the cleared text may stay behind in Manual
                else if (quickEntry) {
                  fillFrom({
                    type: 'expense',
                    paymentMethod: defaultPaymentMethodFor(startAccount?.type),
                    accountId: startAccount?.id,
                  });
                }
              }}
              startAccountId={startAccount?.id ?? ''}
              summary={{
                type, title, categoryId, accountId, transferToAccountId, paymentMethod, date, isSplit,
                amount: parseFloat(amount) || undefined,
                extras: filledIn,
              }}
              onCategory={(id) => {
                setCategoryId(id);
                setError('');
              }}
            />
          )}

          {!isQuick && (
          <>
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

          {/* Amount and date */}
          <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
                Amount ({settings.currency.symbol}) *
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-subtle font-semibold">
                  {settings.currency.symbol}
                </span>
                <input
                  id="tx-amount"
                  type="number"
                  step="any"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setError('');
                  }}
                  className={`w-full min-h-[44px] ${settings.currency.symbol.length > 1 ? 'pl-14' : 'pl-9'} pr-4 py-2 bg-surface border border-line-strong rounded-xl text-fg text-lg font-semibold outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle`}
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
                Date *
              </label>
              <DateField label="Date" value={date} onChange={setDate} />
            </div>
          </div>

          {/* Title / Description */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              {type === 'transfer' ? 'Title (Optional)' : 'Title / Payee *'}
            </label>
            <input
              id="tx-title"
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
              <div className="flex items-center justify-between gap-3 mb-1.5">
                <span className={LABEL_CLASS.replace(' mb-1.5', '')}>{isSplit ? 'Categories *' : 'Category *'}</span>
                <label className="flex items-center gap-2 min-h-[28px] text-xs font-semibold text-fg cursor-pointer">
                  <input type="checkbox" checked={isSplit} onChange={(e) => toggleSplit(e.target.checked)} className="w-4 h-4 accent-accent" />
                  Split across categories
                </label>
              </div>
              {isSplit ? (
                <SplitFields
                  rows={splitRows}
                  total={parseFloat(amount) || 0}
                  categories={availableCategories}
                  onChange={(rows) => {
                    setSplitRows(rows);
                    setError('');
                  }}
                />
              ) : (
              <select
                aria-label="Category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
              >
                {!categoryId && <option value="">Choose a category</option>}
                {availableCategories.map((cat) => (
                  <option key={cat.id} value={cat.id} style={optionDot(cat.color)}>
                    {cat.name}
                  </option>
                ))}
              </select>
              )}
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
                    value={transferToAccountId === accountId && !isGoalTransfer ? '' : transferToAccountId}
                    onChange={(id) => {
                      setTransferToAccountId(id);
                      setError('');
                    }}
                    excludeId={isGoalTransfer ? undefined : accountId}
                  />
                </div>
              </div>
              <p className="mt-1.5 text-xs text-fg-muted">
                {isGoalTransfer
                  ? goalOut
                    ? `Takes this money out of your goal "${goal!.name}".`
                    : `Saves this money for your goal "${goal!.name}". Within one account, it only sets the money apart.`
                  : 'Moves money between your own accounts. It does not count as income or an expense.'}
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

          {/* What most entries do not need */}
          <div className="border-t border-line pt-2">
            <button
              type="button"
              onClick={() => setShowMore(!showMore)}
              aria-expanded={showMore}
              aria-controls="tx-more"
              className="w-full min-h-[44px] flex items-center justify-between gap-3 text-left rounded-xl"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-fg">More details</span>
                {!showMore && (
                  <span className={`block text-xs truncate ${filledIn.length > 0 ? 'font-semibold text-accent-text' : 'text-fg-muted'}`}>
                    {filledIn.length > 0 ? filledIn.join(', ') : moreHint}
                  </span>
                )}
              </span>
              <ChevronDown size={18} aria-hidden="true" className={`flex-shrink-0 text-fg-muted transition-transform ${showMore ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {showMore && (
            <div id="tx-more" className="space-y-5">
            {type === 'expense' && (
              <div>
                <label className="flex items-center gap-2 min-h-[28px] text-xs font-semibold text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={owedRows.length > 0}
                    onChange={(e) => setOwedRows(e.target.checked ? [{ id: newShareId(), person: '', amount: '' }] : [])}
                    className="w-4 h-4 accent-accent"
                  />
                  Split with others who will pay me back
                </label>
                {owedRows.length > 0 && (
                  <div className="mt-2">
                    <OwedFields
                      rows={owedRows}
                      total={parseFloat(amount) || 0}
                      paid={paidBack}
                      newId={newShareId}
                      onChange={(rows) => {
                        setOwedRows(rows);
                        setError('');
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {(type === 'income' || (type === 'expense' && loan)) && (
              <div>
                <label htmlFor="tx-loan" className={LABEL_CLASS}>{type === 'income' ? 'Borrowed from (optional)' : 'Repaid to'}</label>
                <input
                  id="tx-loan"
                  maxLength={60}
                  value={loan}
                  onChange={(e) => setLoan(e.target.value)}
                  placeholder="Only if you have to give it back"
                  autoComplete="off"
                  className={FIELD_CLASS}
                />
                {loan.trim() && (
                  <p className="mt-1.5 text-xs text-fg-muted">
                    {type === 'income' ? `Not counted as income. The app shows that you owe ${loan.trim()}.` : 'Not counted as spending.'}
                  </p>
                )}
              </div>
            )}

            {type === 'expense' && payingGoals.length > 0 && (
              <div>
                <label htmlFor="tx-goal" className={LABEL_CLASS}>Pay from goal (optional)</label>
                <select id="tx-goal" value={goalId} onChange={(e) => setGoalId(e.target.value)} className={FIELD_CLASS}>
                  <option value="">No, use regular money</option>
                  {payingGoals.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
                {goal && (
                  <p className="mt-1.5 text-xs text-fg-muted">
                    {formatCurrency(inGoal, settings.currency, settings.showDecimals)} is saved for {goal.name}.
                    {(parseFloat(amount) || 0) - rowTotal(owedRows) > inGoal && ' The rest comes from your regular money.'}
                  </p>
                )}
              </div>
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
          )}
          </>
          )}

          </div>

          <div className="border-t border-line pb-safe">
          <div className="px-4 sm:px-6 py-3 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              // Three buttons do not fit on the smallest phones, and the X closes the form too
              className={`btn text-fg-muted hover:text-fg hover:bg-muted ${isQuick && quickEntry ? 'max-[359px]:hidden' : ''}`}
            >
              Cancel
            </button>
            {isQuick && quickEntry && !quickEntry.warning && (
              <button type="button" onClick={() => openManual()} className="btn btn-secondary px-3 sm:px-4">
                Edit details
              </button>
            )}
            <button
              type="submit"
              className="btn btn-primary px-3 sm:px-4"
            >
              {transactionToEdit ? 'Save Changes' : isQuick && quickEntry?.warning ? 'Check details' : 'Add Transaction'}
            </button>
          </div>
          </div>
        </form>
      </div>
      {pending && (
        <FundsGate
          change={(txs) => applied(pending, txs)}
          date={pending.date}
          onReady={() => commit(pending)}
          onClose={() => setPending(null)}
          onChangeAccount={() => {
            setPending(null);
            openManual(type === 'transfer' ? 'tx-from' : 'tx-account');
          }}
          card={
            pending.type === 'expense' && !pending.loan
              ? {
                  amount: pending.amount,
                  onChoose: (id) =>
                    setPending({ ...pending, accountId: id, paymentMethod: alignPaymentMethod(pending.paymentMethod, accountType(id)) }),
                }
              : undefined
          }
        />
      )}
    </div>
  );
};

