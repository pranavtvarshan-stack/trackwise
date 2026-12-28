import React from 'react';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { monthOfPeriod, PERIODS, periodForMonth } from '../../utils/period';
import { AccountFilter } from './AccountFilter';
import { MonthPicker } from './MonthPicker';

/** The account and the period shown on Home and Insights. The Ledger uses the same choice. */
export const PeriodBar: React.FC = () => {
  const { filters, setFilters } = useExpense();
  const today = format(new Date(), 'yyyy-MM-dd');

  return (
    <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
      <AccountFilter className="flex-1 min-w-0 sm:flex-none sm:!w-[200px]" />
      <MonthPicker
        value={monthOfPeriod(filters, today)}
        isActive={filters.dateRange === 'custom'}
        onChange={(month) => setFilters((prev) => ({ ...prev, ...periodForMonth(month, today) }))}
        className="flex-shrink-0 sm:order-last"
      />
      <div role="group" aria-label="Period" className="w-full sm:w-auto min-w-0 flex items-center gap-1 p-1 rounded-full bg-strong/60 overflow-x-auto no-scrollbar">
        {PERIODS.map((opt) => (
          <button
            key={opt.id}
            onClick={() => setFilters((prev) => ({ ...prev, dateRange: opt.id }))}
            aria-pressed={filters.dateRange === opt.id}
            className={`flex-1 min-h-[36px] px-4 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
              filters.dateRange === opt.id ? 'bg-hero text-hero-fg' : 'text-fg-muted hover:text-fg'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
};
