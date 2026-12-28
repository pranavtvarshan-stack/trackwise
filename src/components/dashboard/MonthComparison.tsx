import React, { useMemo } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus, Scale } from 'lucide-react';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { formatCurrency } from '../../utils/formatters';
import { CategoryChange, compareWithLastMonth } from '../../utils/insights';
import { CategoryIcon } from '../common/CategoryIcon';
import { EmptyState } from '../common/EmptyState';

const describe = ({ percent }: CategoryChange) => {
  if (percent === null) return { text: 'nothing last month', Icon: ArrowUpRight, tone: 'text-fg-muted' };
  if (percent === 0) return { text: 'same as last month', Icon: Minus, tone: 'text-fg-muted' };
  return percent > 0
    ? { text: `up ${percent}% vs last month`, Icon: ArrowUpRight, tone: 'text-expense-text' }
    : { text: `down ${-percent}% vs last month`, Icon: ArrowDownRight, tone: 'text-income-text' };
};

/** This month's top categories against last month. */
export const MonthComparison: React.FC = () => {
  const { accountTransactions, categories, settings } = useExpense();
  const changes = useMemo(
    () => compareWithLastMonth(accountTransactions, format(new Date(), 'yyyy-MM-dd')),
    [accountTransactions]
  );
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  return (
    <section aria-labelledby="mom-title" className="card p-5 sm:p-6">
      <h3 id="mom-title" className="text-base font-semibold text-fg tracking-tight">This Month vs Last</h3>
      <p className="text-xs text-fg-subtle font-medium mb-4">Top categories, over the same days of each month</p>
      {changes.length === 0 ? (
        <EmptyState icon={Scale} title="No spending yet this month" />
      ) : (
        <ul className="space-y-3">
          {changes.map((change) => {
            const category = byId.get(change.categoryId);
            const color = category?.color ?? '#64748b';
            const { text, Icon, tone } = describe(change);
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
