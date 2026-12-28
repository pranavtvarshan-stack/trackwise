import React, { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { format, parseISO } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { formatCurrency } from '../../utils/formatters';
import { ownAmount } from '../../utils/shares';
import { animateCharts, AXIS_PROPS, CHART_COLORS, formatAxisAmount, GRID_PROPS, TOOLTIP_PROPS } from '../common/chartTheme';

/** Income against spending for the six months up to `lastMonth` (YYYY-MM). */
export const CashFlowChart: React.FC<{ lastMonth: string }> = ({ lastMonth }) => {
  const { accountTransactions, settings } = useExpense();

  const cashflowTrendData = useMemo(() => {
    const monthMap: Record<string, { month: string; income: number; expense: number; rawDate: string }> = {};

    accountTransactions.forEach((tx) => {
      if (tx.type === 'transfer' || tx.date.slice(0, 7) > lastMonth) return;
      try {
        const d = parseISO(tx.date);
        const key = format(d, 'yyyy-MM');
        const monthLabel = format(d, 'MMM yy');

        if (!monthMap[key]) {
          monthMap[key] = { month: monthLabel, income: 0, expense: 0, rawDate: key };
        }

        if (tx.type === 'income') {
          monthMap[key].income += ownAmount(tx);
        } else if (tx.type === 'expense') {
          monthMap[key].expense += ownAmount(tx);
        }
      } catch {
        // ignore invalid dates
      }
    });

    const sortedMonths = Object.values(monthMap)
      .sort((a, b) => a.rawDate.localeCompare(b.rawDate))
      .slice(-6);

    return sortedMonths.length > 0
      ? sortedMonths
      : [{ month: format(parseISO(`${lastMonth}-01`), 'MMM yy'), income: 0, expense: 0, rawDate: '' }];
  }, [accountTransactions, lastMonth]);

  return (
    <div className="card lg:col-span-2 p-5 sm:p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-base font-semibold text-fg tracking-tight">Cash Flow History</h3>
          <p className="text-xs text-fg-subtle font-medium">Monthly Income vs. Spending balance</p>
        </div>
        <div className="flex items-center gap-3 sm:gap-4 text-xs font-semibold">
          <div className="flex items-center gap-1.5 text-fg-muted font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-income-vivid inline-block"></span>
            <span>Income</span>
          </div>
          <div className="flex items-center gap-1.5 text-fg-muted font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-expense-vivid inline-block"></span>
            <span>Expense</span>
          </div>
        </div>
      </div>
      <div className="h-56 sm:h-64 lg:h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={cashflowTrendData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="month" {...AXIS_PROPS} />
            <YAxis {...AXIS_PROPS} width={48} tickFormatter={(value: number) => formatAxisAmount(value, settings.currency.code)} />
            <Tooltip {...TOOLTIP_PROPS} formatter={(val: number) => formatCurrency(val, settings.currency, settings.showDecimals)} />
            <Bar dataKey="income" name="Income" fill={CHART_COLORS.income} isAnimationActive={animateCharts()} radius={[4, 4, 0, 0]} maxBarSize={36} />
            <Bar dataKey="expense" name="Expense" fill={CHART_COLORS.expense} isAnimationActive={animateCharts()} radius={[4, 4, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
