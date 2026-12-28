import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { Transaction } from '../../types';
import { isUsableAccount } from '../../utils/accounts';
import { formatCurrency, roundMoney } from '../../utils/formatters';
import { FundsKind, FundsWarning, fundsWarnings, payersFor } from '../../utils/funds';
import { goalBalances } from '../../utils/goals';
import { AddMoneyDialog } from './AddMoneyDialog';
import { Dialog } from './Dialog';

interface FundsGateProps {
  /** The transactions as they would be afterwards. */
  change: (transactions: Transaction[]) => Transaction[];
  /** Saves the change. Called once, as soon as every account can cover it. */
  onReady: () => void;
  onClose: () => void;
  /** Which problems matter here. */
  kinds?: FundsKind[];
  /** Whether the user may decide to use money saved for goals. */
  canUseGoalMoney?: boolean;
  /** The day the money is needed. */
  date?: string;
  onChangeAccount?: () => void;
  /** Offers to pay an expense with a card instead. */
  card?: { amount: number; onChoose: (accountId: string) => void };
  /** Replaces the usual wording. */
  describe?: (warning: FundsWarning) => string;
}

/**
 * Stands between a form and saving. It saves at once if there is enough money, and otherwise refuses
 * and offers ways to fix it. It works from live balances, so it continues by itself once they are fixed.
 */
export const FundsGate: React.FC<FundsGateProps> = ({
  change,
  onReady,
  onClose,
  kinds = ['short', 'reserved', 'limit'],
  canUseGoalMoney = true,
  date,
  onChangeAccount,
  card,
  describe,
}) => {
  const { accounts, goals, transactions, accountBalances, reserved, settings } = useExpense();
  const [useGoals, setUseGoals] = useState(false);
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const isDone = useRef(false);

  const now = { accounts, goals, transactions };
  const next = change(transactions);
  const warnings = isDone.current
    ? []
    : fundsWarnings(now, next).filter((w) => kinds.includes(w.kind) && !(useGoals && w.kind === 'reserved'));
  const isReady = warnings.length === 0;

  useEffect(() => {
    if (!isReady || isDone.current) return;
    isDone.current = true;
    onReady();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady]);

  if (isReady) return null;

  const adding = warnings.find((w) => w.accountId === addingTo);
  if (adding) {
    return (
      <AddMoneyDialog
        accountId={adding.accountId}
        needed={adding.amount}
        next={next}
        date={date}
        onAdded={() => setAddingTo(null)}
        onClose={() => setAddingTo(null)}
      />
    );
  }

  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);
  const usual = ({ kind, accountId, accountName, amount }: FundsWarning): string => {
    if (kind === 'short') return `Insufficient funds: ${accountName} is short by ${money(amount)}.`;
    if (kind === 'limit') return `This goes over the limit of ${accountName} by ${money(amount)}.`;
    const nextFunds = goalBalances(goals, next);
    const holders = goals.filter((g) => nextFunds.get(g.id)?.byAccount.has(accountId));
    return `This uses ${money(amount)} in ${accountName} that is saved for ${holders.length === 1 ? holders[0].name : 'your goals'}.`;
  };

  /** Whether the other accounts can fill the gap. */
  const totals = (w: FundsWarning): string => {
    if (w.kind !== 'short') return '';
    const others = roundMoney(payersFor(w.accountId, now, next).reduce((sum, p) => sum + p.free, 0));
    if (others >= w.amount) return 'Your other accounts have enough to cover it.';
    const here = Math.max(0, accountBalances.get(w.accountId) ?? 0);
    const missing = roundMoney(w.amount - others);
    const inGoals = roundMoney([...reserved].reduce((sum, [id, n]) => (id === w.accountId ? sum : sum + n), 0));
    return (
      `You have ${money(roundMoney(others + here))} in total. ${money(missing)} is still missing.` +
      (inGoals > 0 ? ` Another ${money(inGoals)} is saved for goals. To use it, take it out on the Goals page first.` : '')
    );
  };

  const cards = card
    ? accounts.filter(
        (a) =>
          a.type === 'credit_card' &&
          isUsableAccount(a) &&
          !warnings.some((w) => w.accountId === a.id) &&
          (!a.creditLimit || a.creditLimit + (accountBalances.get(a.id) ?? 0) >= card.amount)
      )
    : [];
  const isCard = (id: string) => accounts.find((a) => a.id === id)?.type === 'credit_card';
  // Only money from another account can make room on a card
  const fixable = warnings.filter((w) => !isCard(w.accountId) || payersFor(w.accountId, now, next).length > 0);
  const onlyGoals = warnings.every((w) => w.kind === 'reserved');

  return (
    <Dialog title={onlyGoals ? 'This money is saved for a goal' : 'Not enough money'} onClose={onClose}>
      <div role="alert" className="space-y-2">
        {warnings.map((w) => (
          <div key={w.accountId} className="p-3.5 rounded-xl bg-warn-soft border border-warn-line flex gap-2.5 text-warn-text">
            <AlertTriangle size={17} aria-hidden="true" className="flex-shrink-0 mt-0.5" />
            <div className="min-w-0 break-words">
              <p className="text-sm font-semibold">{(describe ?? usual)(w)}</p>
              {!describe && totals(w) && <p className="mt-1 text-xs">{totals(w)}</p>}
            </div>
          </div>
        ))}
      </div>
      {!onlyGoals && <p className="text-sm text-fg-muted">Nothing is saved yet. Choose what to do:</p>}
      <div className="flex flex-col gap-2">
        {fixable.map((w) => (
          <button key={w.accountId} type="button" onClick={() => setAddingTo(w.accountId)} className="btn btn-primary w-full">
            {isCard(w.accountId) ? 'Pay the card first' : 'Add money'}
            {warnings.length > 1 && `: ${w.accountName}`}
          </button>
        ))}
        {cards.map((c) => (
          <button key={c.id} type="button" onClick={() => card!.onChoose(c.id)} className="btn btn-secondary w-full">
            Pay with {c.name}
          </button>
        ))}
        {onChangeAccount && (
          <button type="button" onClick={onChangeAccount} className="btn btn-secondary w-full">Change account</button>
        )}
        {onlyGoals && canUseGoalMoney && (
          <button type="button" onClick={() => setUseGoals(true)} className="btn btn-secondary w-full">Use goal money</button>
        )}
        <button type="button" onClick={onClose} className="btn w-full text-fg-muted hover:text-fg hover:bg-muted">Cancel</button>
      </div>
    </Dialog>
  );
};
