import React, { useMemo } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus, Scale } from 'lucide-react';
import { addMonths, format, parseISO } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { formatCurrency } from '../../utils/formatters';
import { CategoryChange, compareWithLastMonth } from '../../utils/insights';
import { monthEnd, monthLabel } from '../../utils/period';
import { CategoryIcon } from '../common/CategoryIcon';
import { EmptyState } from '../common/EmptyState';

const describe = ({ percent }: CategoryChange, before: string) => {
  if (percent === null) return { text: `nothing in ${before}`, Icon: ArrowUpRight, tone: 'text-fg-muted' };
  if (percent === 0) return { text: `same as ${before}`, Icon: Minus, tone: 'text-fg-muted' };
  return percent > 0
    ? { text: `up ${percent}% vs ${before}`, Icon: ArrowUpRight, tone: 'text-expense-text' }
    : { text: `down ${-percent}% vs ${before}`, Icon: ArrowDownRight, tone: 'text-income-text' };
};

/** The top categories of a month (YYYY-MM) against the month before it. */
export const MonthComparison: React.FC<{ month: string }> = ({ month }) => {
  const { accountTransactions, categories, settings } = useExpense();
  const today = format(new Date(), 'yyyy-MM-dd');
  const isCurrent = month === today.slice(0, 7);
  // A month that is over is compared in full
  const upTo = isCurrent ? today : monthEnd(month);
  const before = monthLabel(format(addMonths(parseISO(`${month}-01`), -1), 'yyyy-MM'), 'MMM');
  const changes = useMemo(() => compareWithLastMonth(accountTransactions, upTo), [accountTransactions, upTo]);
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  return (
    <section aria-labelledby="mom-title" className="card p-5 sm:p-6">
      <h3 id="mom-title" className="text-base font-semibold text-fg tracking-tight">{isCurrent ? 'This Month vs Last' : `${monthLabel(month)} vs ${before}`}</h3>
      <p className="text-xs text-fg-subtle font-medium mb-4">{isCurrent ? 'Top categories, over the same days of each month' : 'Top categories in each month'}</p>
      {changes.length === 0 ? (
        <EmptyState icon={Scale} title={isCurrent ? 'No spending yet this month' : `No spending in ${monthLabel(month)}`} />
      ) : (
        <ul className="space-y-3">
          {changes.map((change) => {
            const category = byId.get(change.categoryId);
            const color = category?.color ?? '#64748b';
            const { text, Icon, tone } = describe(change, before);
            return (
              <li key={change.categoryId} className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ backgroundColor: `${color}20`, color }}
                >
                  <CategoryIcon name={category?.icon ?? 'Tag'} size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-fg truncate">{category?.name ?? 'Other'}</span>
                  <span className={`flex items-center gap-1 text-xs font-medium ${tone}`}>
                    <Icon size={13} aria-hidden="true" className="flex-shrink-0" />
                    {text}
                  </span>
                </span>
                <span className="text-sm font-semibold text-fg">{formatCurrency(change.amount, settings.currency, false)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
