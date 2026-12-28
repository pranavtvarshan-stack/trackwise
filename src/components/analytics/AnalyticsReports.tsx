import React, { useMemo } from 'react';
import { 
  CreditCard, 
  Calendar,
  FileDown,
  Store,
  Tags
} from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { formatCurrency, formatPercentage, paymentMethodLabel } from '../../utils/formatters';
import { categoryShares, ownAmount } from '../../utils/shares';
import { spendByPayee, spendByTag } from '../../utils/insights';
import { PendingSettlements } from '../common/PendingSettlements';
import { PeriodBar } from '../common/PeriodBar';
import { CategoryIcon } from '../common/CategoryIcon';
import { animateCharts, AXIS_PROPS, CHART_COLORS, formatAxisAmount, GRID_PROPS, TOOLTIP_PROPS } from '../common/chartTheme';
import { EmptyState } from '../common/EmptyState';
import { monthOfPeriod } from '../../utils/period';
import { AccountSummary } from './AccountSummary';
import { BalanceTrend } from './BalanceTrend';
import { CashFlowChart } from './CashFlowChart';
import { CategoryShare } from './CategoryShare';
import { MonthComparison } from './MonthComparison';
import { SpendRanking } from './SpendRanking';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  PieChart, 
  Pie, 
  Cell,
  CartesianGrid
} from 'recharts';
import { format, parseISO, getDay } from 'date-fns';

const METHOD_COLORS = ['#2c8e6c', '#d0a23e', '#e2725c', '#5b9cc0', '#ec4899', '#84cc16', '#a855f7', '#ef4444'];

const DAYS_OF_WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const AnalyticsReports: React.FC = () => {
  const { filteredTransactions, categories, paymentMethods, settings, totalExpenses, filters, exportCSV } = useExpense();
  const today = format(new Date(), 'yyyy-MM-dd');
  const month = monthOfPeriod(filters, today) ?? today.slice(0, 7);

  const categoryMap = useMemo(() => {
    return new Map(categories.map((c) => [c.id, c]));
  }, [categories]);

  // Category detailed breakdown stats
  const categoryStats = useMemo(() => {
    const map: Record<string, { count: number; total: number }> = {};
    filteredTransactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        categoryShares(t).forEach(({ categoryId, amount }) => {
          if (!map[categoryId]) {
            map[categoryId] = { count: 0, total: 0 };
          }
          map[categoryId].count++;
          map[categoryId].total += amount;
        });
      });

    return Object.entries(map)
      .map(([catId, data]) => {
        const cat = categoryMap.get(catId);
        const percent = totalExpenses > 0 ? (data.total / totalExpenses) * 100 : 0;
        return {
          catId,
          name: cat?.name || 'Other',
          icon: cat?.icon || 'Tag',
          color: cat?.color || '#64748b',
          total: data.total,
          count: data.count,
          average: data.total / data.count,
          percentage: percent,
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [filteredTransactions, categoryMap, totalExpenses]);

  // Payment method distribution
  const paymentMethodData = useMemo(() => {
    const map: Record<string, number> = {};
    filteredTransactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        const label = paymentMethodLabel(t.paymentMethod, paymentMethods);
        map[label] = (map[label] || 0) + ownAmount(t);
      });

    return Object.entries(map)
      .map(([name, amount]) => ({ name, value: Math.round(amount * 100) / 100 }))
      .sort((a, b) => b.value - a.value)
      .map((item, i) => ({ ...item, color: METHOD_COLORS[i % METHOD_COLORS.length] }));
  }, [filteredTransactions, paymentMethods]);

  const payees = useMemo(() => spendByPayee(filteredTransactions), [filteredTransactions]);
  const tags = useMemo(() => spendByTag(filteredTransactions), [filteredTransactions]);

  // Day of week spending analysis
  const dayOfWeekData = useMemo(() => {
    const daysTotal = [0, 0, 0, 0, 0, 0, 0];
    const daysCount = [0, 0, 0, 0, 0, 0, 0];

    filteredTransactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        try {
          const dayIdx = getDay(parseISO(t.date));
          daysTotal[dayIdx] += ownAmount(t);
          daysCount[dayIdx]++;
        } catch {
          // ignore
        }
      });

    return DAYS_OF_WEEK.map((name, idx) => ({
      day: name,
      amount: Math.round(daysTotal[idx] * 100) / 100,
      count: daysCount[idx],
    }));
  }, [filteredTransactions]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          {/* The page header already shows this title on computers */}
          <h2 className="lg:sr-only text-xl sm:text-2xl font-bold tracking-tight text-fg">Analytics & Insights</h2>
          <p className="text-xs text-fg-subtle font-medium mt-0.5">
            Deep dive into spending behaviors, payment channels, and weekday patterns
          </p>
        </div>
        <button onClick={exportCSV} className="btn btn-secondary self-start sm:self-auto">
          <FileDown size={15} aria-hidden="true" />
          <span>Export CSV</span>
        </button>
      </div>

      <PeriodBar />

      <PendingSettlements />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <CashFlowChart lastMonth={month} />
        <CategoryShare />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <BalanceTrend />
        <MonthComparison month={month} />
      </div>

      <AccountSummary />

      {/* Top 2 Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Payment Channels Pie */}
        <div className="card p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-fg tracking-tight">Payment Methods Breakdown</h3>
              <p className="text-xs text-fg-subtle font-medium">How you paid for your expenses</p>
            </div>
            <CreditCard size={18} className="text-fg-subtle" />
          </div>

          {paymentMethodData.length === 0 ? (
            <EmptyState icon={CreditCard} title="No expense transactions to show" />
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="h-52 w-52 relative flex-shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentMethodData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={2}
                      stroke={CHART_COLORS.surface}
                      isAnimationActive={animateCharts()}
                    >
                      {paymentMethodData.map((entry, index) => (
                        <Cell key={`cell-pm-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip {...TOOLTIP_PROPS} formatter={(val: number) => formatCurrency(val, settings.currency, settings.showDecimals)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="flex-1 w-full space-y-2">
                {paymentMethodData.map((pm) => (
                  <div key={pm.name} className="flex items-center justify-between text-xs p-1 rounded-lg hover:bg-muted transition-colors">
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: pm.color }} />
                      <span className="text-fg font-semibold truncate">{pm.name}</span>
                    </div>
                    <span className="text-fg font-semibold ml-2">
                      {formatCurrency(pm.value, settings.currency, false)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Day of the Week Pattern */}
        <div className="card p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-fg tracking-tight">Weekday Spending Heat</h3>
              <p className="text-xs text-fg-subtle font-medium">Identify which days of the week incur the most cost</p>
            </div>
            <Calendar size={18} className="text-fg-subtle" />
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dayOfWeekData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid {...GRID_PROPS} />
                <XAxis dataKey="day" {...AXIS_PROPS} />
                <YAxis {...AXIS_PROPS} width={48} tickFormatter={(value: number) => formatAxisAmount(value, settings.currency.code)} />
                <Tooltip {...TOOLTIP_PROPS} formatter={(val: number) => formatCurrency(val, settings.currency, settings.showDecimals)} />
                <Bar dataKey="amount" name="Total Spent" fill={CHART_COLORS.accent} isAnimationActive={animateCharts()} radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <SpendRanking
          title="Top Merchants & Payees"
          description="Where most of your money goes"
          icon={Store}
          groups={payees}
          emptyTitle="No expenses in this period"
        />
        <SpendRanking
          title="Tag Breakdown"
          description="An expense with several tags counts under each"
          icon={Tags}
          groups={tags}
          emptyTitle="No tagged expenses in this period"
        />
      </div>

      {/* Comprehensive Category Breakdown Table */}
      <div className="card overflow-hidden">
        <div className="p-5 border-b border-line flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-fg">Category Analytics Matrix</h3>
            <p className="text-xs text-fg-muted">Totals, volume, and average order value per category</p>
          </div>
          <span className="text-xs font-semibold text-fg-muted bg-muted px-3 py-1 rounded-full">
            {categoryStats.length} Categories Active
          </span>
        </div>

        {categoryStats.length === 0 ? (
          <EmptyState icon={Calendar} title="No expenses found in the selected period." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-muted border-b border-line text-fg-muted font-semibold uppercase tracking-wider">
                  <th className="py-3 px-5">Category</th>
                  <th className="py-3 px-4 text-right">Transactions</th>
                  <th className="py-3 px-4 text-right">Total Spent</th>
                  <th className="py-3 px-4 text-right">Average / Tx</th>
                  <th className="py-3 px-5 text-right">% of Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {categoryStats.map((item) => (
                  <tr key={item.catId} className="hover:bg-muted transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                          style={{
                            backgroundColor: `${item.color}20`,
                            color: item.color,
                          }}
                        >
                          <CategoryIcon name={item.icon} size={15} />
                        </div>
                        <span className="font-semibold text-fg">{item.name}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right text-fg-muted font-medium">
                      {item.count}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-fg">
                      {formatCurrency(item.total, settings.currency, settings.showDecimals)}
                    </td>
                    <td className="py-3.5 px-4 text-right text-fg-muted font-medium">
                      {formatCurrency(item.average, settings.currency, settings.showDecimals)}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <span className="inline-block px-2 py-0.5 bg-accent-soft text-accent-text font-semibold rounded-md">
                        {formatPercentage(item.percentage)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

