import React, { useState } from 'react';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { Transaction } from '../../types';
import { defaultPaymentMethodFor } from '../../utils/accounts';
import { payersFor, planTransfers } from '../../utils/funds';
import { openLoans } from '../../utils/loans';
import { formatCurrency, roundMoney } from '../../utils/formatters';
import { Dialog } from './Dialog';
import { FIELD_CLASS, LABEL_CLASS } from './formStyles';

type Source = 'transfer' | 'income' | 'loan' | 'opening';
const COMBINE = 'combine';

interface AddMoneyDialogProps {
  accountId: string;
  /** What is missing. */
  needed: number;
  /** The day the money has to be there. Today if left out. */
  date?: string;
  /** The transactions after what is waiting to be saved, so its money is not offered here. */
  next?: Transaction[];
  onAdded: () => void;
  onClose: () => void;
}

/** Asks where missing money comes from, and records it, so an account does not go below zero. */
export const AddMoneyDialog: React.FC<AddMoneyDialogProps> = ({ accountId, needed, date, next, onAdded, onClose }) => {
  const { accounts, goals, transactions, reserved, categories, settings, addTransactions, updateAccount } = useExpense();
  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);
  const account = accounts.find((a) => a.id === accountId);
  const payers = payersFor(accountId, { accounts, goals, transactions }, next);
  const others = roundMoney(payers.reduce((sum, p) => sum + p.free, 0));
  const isCard = account?.type === 'credit_card';
  const incomeCategories = categories.filter((c) => c.type === 'income');
  const people = openLoans(transactions).map((l) => l.person);

  // What the other accounts have counts first. Only the rest has to come from somewhere else.
  const suggest = (s: Source) => String(s === 'transfer' ? Math.min(needed, others) : others < needed ? roundMoney(needed - others) : needed);
  const start: Source = isCard || others >= needed ? 'transfer' : 'income';
  const [source, setSource] = useState<Source>(start);
  const [amount, setAmount] = useState(suggest(start));
  const [isEdited, setIsEdited] = useState(false);
  const [payerId, setPayerId] = useState(payers.length > 1 && payers[0].free < Number(suggest('transfer')) ? COMBINE : payers[0]?.account.id ?? '');
  const [categoryId, setCategoryId] = useState(incomeCategories[0]?.id ?? '');
  const [person, setPerson] = useState('');
  const [error, setError] = useState('');

  if (!account) return null;

  // Always listed, so it is clear why it cannot be used when the other accounts are empty
  const hasGoalMoney = accounts.some((a) => a.id !== accountId && (reserved.get(a.id) ?? 0) > 0);
  const options: { value: Source; label: string; hint: string; disabled?: boolean }[] = [
    {
      value: 'transfer',
      label: payers.length > 1 ? 'Move it from my other accounts' : 'Move it from another account',
      hint:
        payers.length === 0
          ? hasGoalMoney
            ? 'Not possible now. The money in your other accounts is saved for goals.'
            : 'Not possible now. Your other accounts have no money to move.'
          : others < needed
            ? `Your other accounts can give ${money(others)} of it.`
            : 'Recorded as a transfer.',
      disabled: payers.length === 0,
    },
    ...(isCard
      ? []
      : [
          { value: 'income' as const, label: 'I received this money', hint: 'Recorded as income.' },
          { value: 'loan' as const, label: 'I borrowed it from someone', hint: 'Not income. The app remembers that you owe it.' },
          { value: 'opening' as const, label: 'I already had this money', hint: 'Raises the opening balance. Not counted as income.' },
        ]),
  ];
  const plan = planTransfers(payerId === COMBINE ? payers : payers.filter((p) => p.account.id === payerId), roundMoney(Number(amount) || 0));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = roundMoney(Number(amount));
    if (!(value > 0)) return setError('Enter an amount above 0.');
    const base = { date: date || format(new Date(), 'yyyy-MM-dd'), tags: [], title: `Money added to ${account.name}` };
    if (source === 'transfer') {
      if (!plan) {
        const payer = payers.find((p) => p.account.id === payerId);
        return setError(payer ? `${payer.account.name} has only ${money(payer.free)} free to spend.` : `Your other accounts have only ${money(others)} free to spend.`);
      }
      addTransactions(
        plan.map((part) => ({
          ...base,
          amount: part.amount,
          type: 'transfer' as const,
          categoryId: '',
          accountId: part.account.id,
          transferToAccountId: accountId,
          paymentMethod: defaultPaymentMethodFor(part.account.type),
        }))
      );
    } else if (source === 'opening') {
      updateAccount(accountId, { openingBalance: roundMoney(account.openingBalance + value) });
    } else {
      const lender = person.trim();
      if (source === 'loan' && !lender) return setError('Enter the name of the person you borrowed from.');
      if (source === 'income' && !categoryId) return setError('Choose a category.');
      addTransactions([
        {
          ...base,
          ...(source === 'loan' ? { title: `Borrowed from ${lender}`, loan: lender } : {}),
          amount: value,
          type: 'income',
          categoryId: source === 'income' ? categoryId : (incomeCategories.find((c) => c.id === 'cat_other_income') ?? incomeCategories[0])?.id ?? '',
          accountId,
          paymentMethod: defaultPaymentMethodFor(account.type),
        },
      ]);
    }
    onAdded();
  };

  return (
    <Dialog title={isCard ? `Pay ${account.name}` : `Add money to ${account.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p role="alert" className="p-3 text-sm text-expense-text bg-expense-soft border border-expense-line rounded-xl">{error}</p>
        )}
        <div>
          <label htmlFor="add-money-amount" className={LABEL_CLASS}>Amount ({settings.currency.symbol})</label>
          <input
            id="add-money-amount"
            type="number"
            step="any"
            autoFocus
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setIsEdited(true);
              setError('');
            }}
            className={FIELD_CLASS}
          />
          <p className="mt-1.5 text-xs text-fg-muted">{money(needed)} is {isCard ? 'over the limit' : 'missing'}.</p>
        </div>
        <fieldset className="space-y-2">
          <legend className={LABEL_CLASS}>Where is it from?</legend>
          {options.map((o) => (
            <label
              key={o.value}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border ${o.disabled ? 'cursor-not-allowed bg-muted' : 'cursor-pointer'} ${
                source === o.value ? 'border-accent-vivid bg-accent-soft' : 'border-line-strong'
              }`}
            >
              <input
                type="radio"
                name="money-source"
                checked={source === o.value}
                disabled={o.disabled}
                onChange={() => {
                  setSource(o.value);
                  if (!isEdited) setAmount(suggest(o.value));
                  setError('');
                }}
                className="w-4 h-4 flex-shrink-0 accent-accent"
              />
              <span>
                <span className={`block text-sm font-medium ${o.disabled ? 'text-fg-muted' : 'text-fg'}`}>{o.label}</span>
                <span className="block text-xs text-fg-muted">{o.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {source === 'transfer' && (
          <div>
            <label htmlFor="add-money-from" className={LABEL_CLASS}>From account</label>
            <select
              id="add-money-from"
              value={payerId}
              onChange={(e) => {
                setPayerId(e.target.value);
                setError('');
              }}
              className={FIELD_CLASS}
            >
              {payers.length > 1 && <option value={COMBINE}>Combine accounts ({money(others)} free)</option>}
              {payers.map((p) => (
                <option key={p.account.id} value={p.account.id}>{p.account.name} ({money(p.free)} free)</option>
              ))}
            </select>
            {payerId === COMBINE && plan && plan.length > 0 && (
              <p role="status" className="mt-1.5 text-xs text-fg-muted">
                Takes {plan.map((part) => `${money(part.amount)} from ${part.account.name}`).join(' and ')}.
              </p>
            )}
          </div>
        )}
        {source === 'loan' && (
          <div>
            <label htmlFor="add-money-person" className={LABEL_CLASS}>Borrowed from</label>
            <input
              id="add-money-person"
              list="add-money-people"
              maxLength={60}
              value={person}
              onChange={(e) => {
                setPerson(e.target.value);
                setError('');
              }}
              placeholder="e.g. Ravi"
              autoComplete="off"
              className={FIELD_CLASS}
            />
            <datalist id="add-money-people">
              {people.map((name) => <option key={name} value={name} />)}
            </datalist>
          </div>
        )}
        {source === 'income' && (
          <div>
            <label htmlFor="add-money-category" className={LABEL_CLASS}>Category</label>
            <select id="add-money-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={FIELD_CLASS}>
              {incomeCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">Back</button>
          <button type="submit" className="btn btn-primary">{isCard ? 'Pay card' : 'Add money'}</button>
        </div>
      </form>
    </Dialog>
  );
};
