import React, { useMemo } from 'react';
import { PiggyBank } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useExpense } from '../../context/ExpenseContext';
import { formatCurrency } from '../../utils/formatters';
import { spendByCategory } from '../../utils/shares';
import { animateCharts, CHART_COLORS, TOOLTIP_PROPS } from '../common/chartTheme';
import { EmptyState } from '../common/EmptyState';

/** Where the money went in the chosen period. */
export const CategoryShare: React.FC = () => {
  const { filteredTransactions, categories, settings } = useExpense();
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const categoryChartData = useMemo(() => {
    return [...spendByCategory(filteredTransactions)]
      .map(([catId, amount]) => {
        const cat = categoryMap.get(catId);
        return {
          name: cat ? cat.name : 'Other',
          value: Math.round(amount * 100) / 100,
          color: cat ? cat.color : '#94a3b8',
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [filteredTransactions, categoryMap]);

  return (
    <div className="card p-5 sm:p-6 flex flex-col">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-base font-semibold text-fg tracking-tight">Category Share</h3>
        <span className="text-xs font-semibold uppercase tracking-wider text-fg-subtle bg-muted px-2 py-0.5 rounded-full">Expenses</span>
      </div>
      {categoryChartData.length === 0 ? (
        <EmptyState icon={PiggyBank} title="No expenses yet" description="No expense data found for this period" />
      ) : (
        <>
          <div className="h-48 w-full relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryChartData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={75}
                  paddingAngle={2}
                  stroke={CHART_COLORS.surface}
                  isAnimationActive={animateCharts()}
                >
                  {categoryChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip {...TOOLTIP_PROPS} formatter={(val: number) => formatCurrency(val, settings.currency, settings.showDecimals)} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5 max-h-36 overflow-y-auto pr-1 custom-scrollbar">
            {categoryChartData.slice(0, 5).map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs p-1 rounded-lg hover:bg-muted transition-colors">
                <div className="flex items-center gap-2 truncate">
                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: item.color }} />
                  <span className="text-fg truncate font-semibold">{item.name}</span>
                </div>
                <span className="text-fg font-semibold whitespace-nowrap ml-2">
                  {formatCurrency(item.value, settings.currency, false)}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
