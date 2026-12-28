import React, { useMemo } from 'react';
import { ChevronRight, HandCoins } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { formatCurrency } from '../../utils/formatters';
import { openLoans } from '../../utils/loans';
import { pendingSettlements } from '../../utils/shares';

/** One line each for what friends owe the user and what the user owes. The details are on their own pages. */
export const MoneyOwed: React.FC<{ onNavigateToTab: (tab: string) => void }> = ({ onNavigateToTab }) => {
  const { transactions, settings } = useExpense();
  const lines = useMemo(() => {
    const sum = (items: { remaining: number }[]) => items.reduce((total, i) => total + i.remaining, 0);
    return [
      { text: 'Others owe you', amount: sum(pendingSettlements(transactions)), tab: 'analytics' },
      { text: 'You owe', amount: sum(openLoans(transactions)), tab: 'accounts' },
    ].filter((line) => line.amount > 0);
  }, [transactions]);
  if (lines.length === 0) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
      {lines.map(({ text, amount, tab }) => (
        <button
          key={tab}
          type="button"
          onClick={() => onNavigateToTab(tab)}
          className="card min-h-[56px] px-5 py-3 flex items-center gap-3 text-left hover:bg-muted transition-colors"
        >
          <HandCoins size={18} aria-hidden="true" className="flex-shrink-0 text-accent-text" />
          <span className="min-w-0 flex-1 text-sm font-medium text-fg-muted truncate">
            {text} <span className="font-semibold text-fg">{formatCurrency(amount, settings.currency, settings.showDecimals)}</span>
          </span>
          <ChevronRight size={16} aria-hidden="true" className="flex-shrink-0 text-fg-subtle" />
        </button>
      ))}
    </div>
  );
};
