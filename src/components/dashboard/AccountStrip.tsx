import React, { useMemo } from 'react';
import { Check, ChevronRight, Layers } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { ACCOUNT_TYPE_ICONS, computeAccountActivity, computeTotals, NO_ACTIVITY } from '../../utils/accounts';
import { isOverdrawn } from '../../utils/funds';
import { formatCurrency } from '../../utils/formatters';
import { ACCOUNT_TILES } from '../common/accountTiles';
import { CategoryIcon } from '../common/CategoryIcon';

interface AccountStripProps {
  onManageAccounts: () => void;
}

/** Balance and period spending for each account, plus the combined total. Selecting one filters the app. */
export const AccountStrip: React.FC<AccountStripProps> = ({ onManageAccounts }) => {
  const { accounts, accountBalances, reserved, totalBalance, periodTransactions, filters, setFilters, settings } = useExpense();
  const activity = useMemo(() => computeAccountActivity(periodTransactions), [periodTransactions]);
  const totalSpent = useMemo(() => computeTotals(periodTransactions).expense, [periodTransactions]);

  const cards = accounts
    .filter((a) => !a.isArchived || accountBalances.get(a.id) !== 0 || filters.accountId === a.id)
    .map((a) => ({
      id: a.id,
      name: a.isArchived ? `${a.name} (archived)` : a.name,
      icon: ACCOUNT_TYPE_ICONS[a.type],
      tile: ACCOUNT_TILES[a.type],
      balance: accountBalances.get(a.id) ?? 0,
      kept: reserved.get(a.id) ?? 0,
      isCard: a.type === 'credit_card',
      isOverdrawn: isOverdrawn(a, accountBalances.get(a.id) ?? 0),
      spent: (activity.get(a.id) ?? NO_ACTIVITY).expense,
    }));

  const hasCardDebt = cards.some((c) => c.isCard && c.balance < 0);
  const totalKept = [...reserved.values()].reduce((sum, n) => sum + n, 0);
  const select = (accountId: string) => setFilters((prev) => ({ ...prev, accountId }));
  const isAll = filters.accountId === 'all';

  return (
    <section aria-label="Accounts">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-lg font-bold text-fg">Accounts</h3>
        <button
          type="button"
          onClick={onManageAccounts}
          className="min-h-[32px] text-sm font-semibold text-accent-text hover:underline flex items-center gap-0.5"
        >
          Manage accounts
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3 sm:gap-4">
        {[
          { id: 'all', name: 'All Accounts', icon: null, tile: 'bg-surface border border-line-strong', balance: totalBalance, kept: totalKept, isCard: false, isOverdrawn: false, spent: totalSpent },
          ...cards,
        ].map((card) => {
          const isSelected = filters.accountId === card.id;
          return (
            <button
              key={card.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => select(card.id)}
              className={`min-w-0 p-4 rounded-3xl text-left transition-shadow hover:ring-2 hover:ring-line-strong ${card.tile} ${
                card.id === 'all' ? 'col-span-2 sm:col-span-1' : ''
              } ${isSelected ? 'ring-2 ring-accent-vivid' : ''}`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-fg">
                {card.icon ? (
                  <CategoryIcon name={card.icon} size={18} className="flex-shrink-0" />
                ) : (
                  <Layers size={18} aria-hidden="true" className="flex-shrink-0" />
                )}
                <span className="truncate" title={card.name}>{card.name}</span>
                {isSelected && <Check size={16} aria-hidden="true" className="ml-auto flex-shrink-0 text-accent-text" />}
              </span>
              <span
                className={`block mt-5 text-xl font-bold tracking-tight truncate ${
                  card.balance < 0 ? 'text-expense-text' : 'text-fg'
                }`}
              >
                {formatCurrency(card.isCard ? Math.abs(card.balance) : card.balance, settings.currency, settings.showDecimals)}
              </span>
              {card.id === 'all' && hasCardDebt && <span className="block mt-0.5 text-xs text-fg-muted">After what you owe on cards</span>}
              {card.isCard && card.balance !== 0 && (
                <span className="block mt-0.5 text-xs font-semibold text-fg">{card.balance < 0 ? 'You owe' : 'Extra on card'}</span>
              )}
              <span className="block mt-0.5 text-xs text-fg-muted truncate">
                Spent {formatCurrency(card.spent, settings.currency, false)}
              </span>
              {card.kept > 0 && (
                <span className="block mt-0.5 text-xs text-fg-muted truncate">
                  Free {formatCurrency(card.balance - card.kept, settings.currency, false)}
                </span>
              )}
              {card.isOverdrawn && <span className="block mt-0.5 text-xs font-semibold text-expense-text">Below zero</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
};
