import React, { useMemo } from 'react';
import { LineChart as LineChartIcon } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { formatCurrency } from '../../utils/formatters';
import { balanceTrend } from '../../utils/insights';
import { animateCharts, AXIS_PROPS, CHART_COLORS, formatAxisAmount, GRID_PROPS, TOOLTIP_PROPS } from '../common/chartTheme';
import { EmptyState } from '../common/EmptyState';

/** The total balance, or the chosen account's, at the end of each month. */
export const BalanceTrend: React.FC = () => {
  const { accountTransactions, filters, accountBalances, totalBalance, settings } = useExpense();
  const isAll = filters.accountId === 'all';
  const balance = isAll ? totalBalance : accountBalances.get(filters.accountId) ?? 0;
  const points = useMemo(
    () => balanceTrend(accountTransactions, filters.accountId, balance, format(new Date(), 'yyyy-MM-dd')),
    [accountTransactions, filters.accountId, balance]
  );
  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);
  const change = points.length > 0 ? balance - points[0].balance : 0;

  return (
    <section aria-labelledby="trend-title" className="card lg:col-span-2 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 mb-4">
        <div>
          <h3 id="trend-title" className="text-base font-semibold text-fg tracking-tight">
            {isAll ? 'Net Worth Trend' : 'Balance Trend'}
          </h3>
          <p className="text-xs text-fg-subtle font-medium">
            {isAll ? 'All accounts together' : 'This account'}, at the end of each month
          </p>
        </div>
        {points.length > 0 && (
          <div className="sm:text-right">
            <div className="text-lg font-bold text-fg">{money(balance)}</div>
            <div className="text-xs text-fg-muted font-medium">
              {change === 0 ? 'No change' : `${change > 0 ? 'Up' : 'Down'} ${money(Math.abs(change))}`} since {points[0].label}
            </div>
          </div>
        )}
      </div>
      {points.length === 0 ? (
        <EmptyState icon={LineChartIcon} title="Your balance over time will show here" />
      ) : (
        <>
          <div className="h-52 sm:h-60 w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid {...GRID_PROPS} />
                <XAxis dataKey="label" {...AXIS_PROPS} minTickGap={16} />
                <YAxis {...AXIS_PROPS} width={48} tickFormatter={(value: number) => formatAxisAmount(value, settings.currency.code)} />
                <Tooltip {...TOOLTIP_PROPS} cursor={{ stroke: 'rgb(var(--line-strong))' }} formatter={(val: number) => money(val)} />
                <Area
                  dataKey="balance"
                  name="Balance"
                  type="linear"
                  stroke={CHART_COLORS.accent}
                  strokeWidth={2}
                  fill={CHART_COLORS.accent}
                  fillOpacity={0.12}
                  activeDot={{ r: 5, stroke: CHART_COLORS.surface, strokeWidth: 2 }}
                  isAnimationActive={animateCharts()}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <ul className="sr-only">
            {points.map((p) => (
              <li key={p.month}>
                {p.label}: {money(p.balance)}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
};
