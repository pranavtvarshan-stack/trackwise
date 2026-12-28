import React from 'react';
import { ChevronDown } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { format } from 'date-fns';
import { safeToSpend } from '../../utils/budgets';
import { formatCurrency } from '../../utils/formatters';

interface SpendHeroProps {
  periodLabel: string;
  spent: number;
  count: number;
  /** The current month against the overall cap or all category budgets. Null when there are none. */
  budget: { limit: number; spent: number; isCap: boolean } | null;
  /** For a month that is over: how many days it had. The budget is about this month, so it is left out. */
  pastDays?: number;
  isExpanded: boolean;
  onToggle: () => void;
}

/** The first thing on the dashboard: what was spent, and how much of the budget is left. */
export const SpendHero: React.FC<SpendHeroProps> = ({ periodLabel, spent, count, budget, pastDays, isExpanded, onToggle }) => {
  const { settings } = useExpense();
  const money = (value: number, decimals = false) => formatCurrency(value, settings.currency, decimals);
  const remaining = budget ? budget.limit - budget.spent : 0;
  const used = budget && budget.limit > 0 ? Math.min(budget.spent / budget.limit, 1) : 0;

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isExpanded}
      className={`on-hero relative overflow-hidden col-span-2 lg:row-span-2 min-w-0 flex flex-col justify-between gap-8 p-5 sm:p-7 rounded-3xl bg-hero text-hero-fg text-left ${
        isExpanded ? 'ring-2 ring-hero-gold' : ''
      }`}
    >
      {/* Decorative shapes */}
      <span aria-hidden="true" className="absolute -right-16 -top-20 w-56 h-56 rounded-full bg-hero-line/60" />
      <span aria-hidden="true" className="absolute right-20 -top-10 w-24 h-24 rounded-full border-[14px] border-hero-gold/25" />

      <span className="relative block w-full">
        <span className="flex items-center gap-2 text-base font-semibold">
          You spent
          <span className="px-2.5 py-1 rounded-full bg-hero-fg text-hero text-xs font-semibold">{periodLabel}</span>
          <ChevronDown
            size={18}
            aria-hidden="true"
            className={`ml-auto transition-transform ${isExpanded ? 'rotate-180' : ''}`}
          />
        </span>
        <span className="block mt-3 text-4xl sm:text-5xl font-bold tracking-tight truncate">
          {money(spent, settings.showDecimals)}
        </span>
        <span className="block mt-1.5 text-sm text-hero-muted">
          {count} expense{count === 1 ? '' : 's'}
        </span>
      </span>

      <span className="relative block w-full">
        {pastDays ? (
          <span className="block text-sm text-hero-muted">
            <span className="text-lg font-bold text-hero-gold">{money(spent / pastDays)}</span> a day on average
          </span>
        ) : budget ? (
          <>
            <span className="block mb-1 text-xs font-medium text-hero-muted">
              {budget.isCap ? "This month's cap" : "This month's budgets"}, all accounts
            </span>
            <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="text-lg font-bold text-hero-gold">
                {money(Math.abs(remaining))} {remaining >= 0 ? 'left' : 'over'}
              </span>
              <span className="text-hero-muted">of {money(budget.limit)}</span>
            </span>
            <span aria-hidden="true" className="block mt-2 h-3 rounded-full bg-hero-line overflow-hidden">
              <span
                className="block h-full w-full rounded-full bg-hero-gold origin-left transition-transform duration-300"
                style={{ transform: `scaleX(${used})` }}
              />
            </span>
            <span className="block mt-2 text-xs text-hero-muted">
              {money(safeToSpend(remaining, format(new Date(), 'yyyy-MM-dd')))} safe to spend today
            </span>
          </>
        ) : (
          <span className="block text-sm text-hero-muted">Set a budget to see how much you have left.</span>
        )}
      </span>
    </button>
  );
};
