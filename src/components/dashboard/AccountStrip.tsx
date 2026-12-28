import React, { useMemo } from 'react';
import { ChevronRight, Layers } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { ACCOUNT_TYPE_ICONS, computeAccountActivity, computeTotals, NO_ACTIVITY } from '../../utils/accounts';
import { formatCurrency } from '../../utils/formatters';
import { CategoryIcon } from '../common/CategoryIcon';
import { CARD_CLASS } from '../common/formStyles';

interface AccountStripProps {
  onManageAccounts: () => void;
}

/** Balance and period spending for each account, plus the combined total. Selecting one filters the app. */
export const AccountStrip: React.FC<AccountStripProps> = ({ onManageAccounts }) => {
  const { accounts, accountBalances, totalBalance, periodTransactions, filters, setFilters, settings } = useExpense();
  const activity = useMemo(() => computeAccountActivity(periodTransactions), [periodTransactions]);
  const totalSpent = useMemo(() => computeTotals(periodTransactions).expense, [periodTransactions]);

  const cards = [
    { id: 'all', name: 'All Accounts', icon: null as string | null, balance: totalBalance, spent: totalSpent },
    ...accounts
      .filter((a) => !a.isArchived || accountBalances.get(a.id) !== 0 || filters.accountId === a.id)
      .map((a) => ({
        id: a.id,
        name: a.isArchived ? `${a.name} (archived)` : a.name,
        icon: ACCOUNT_TYPE_ICONS[a.type],
        balance: accountBalances.get(a.id) ?? 0,
        spent: (activity.get(a.id) ?? NO_ACTIVITY).expense,
      })),
  ];

  return (
    <section aria-label="Accounts" className={`${CARD_CLASS} p-4 sm:p-5`}>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">Accounts</h3>
        <button
          type="button"
          onClick={onManageAccounts}
          className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 flex items-center gap-1"
        >
          Manage accounts
          <ChevronRight size={14} />
        </button>
      </div>
      <div className="flex gap-3 overflow-x-auto p-1 -m-1 pb-2">
        {cards.map((card) => {
          const isSelected = filters.accountId === card.id;
          return (
            <button
              key={card.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setFilters((prev) => ({ ...prev, accountId: card.id }))}
              className={`flex-shrink-0 w-44 sm:w-48 p-3.5 rounded-2xl border text-left transition ${
                isSelected
                  ? 'bg-indigo-50/90 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-600 ring-2 ring-indigo-500/20'
                  : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200/70 dark:border-slate-700/60 hover:bg-slate-100/70 dark:hover:bg-slate-800/80'
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                {card.icon ? <CategoryIcon name={card.icon} size={14} className="flex-shrink-0" /> : <Layers size={14} className="flex-shrink-0" />}
                <span className="truncate" title={card.name}>{card.name}</span>
              </span>
              <span
                className={`block mt-1.5 text-base font-black tracking-tight truncate ${
                  card.balance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
                }`}
              >
                {formatCurrency(card.balance, settings.currency, settings.showDecimals)}
              </span>
              <span className="block mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Spent {formatCurrency(card.spent, settings.currency, false)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
