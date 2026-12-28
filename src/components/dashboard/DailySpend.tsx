import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, format, parseISO } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { Transaction } from '../../types';
import { billsByDay, monthDays, spendByDay, weekOf } from '../../utils/dailySpend';
import { formatCurrency } from '../../utils/formatters';
import { monthEnd, monthLabel } from '../../utils/period';
import { formatAxisAmount } from '../common/chartTheme';

type View = 'week' | 'month';
const VIEW_KEY = 'trackwise_daily_view';
const VIEWS: { id: View; label: string }[] = [
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** From no spending to the most. */
const SHADES = ['bg-muted text-fg-muted', 'bg-accent-soft text-fg', 'bg-accent-line text-fg', 'bg-accent text-white'];

const day = (date: string, style: string) => format(parseISO(date), style);

interface DailySpendProps {
  /** The month chosen on Home (YYYY-MM). */
  month: string;
  today: string;
  renderTransaction: (tx: Transaction) => React.ReactNode;
}

/** Spending per day, as bars for one week or as a calendar for the month. */
export const DailySpend: React.FC<DailySpendProps> = ({ month, today, renderTransaction }) => {
  const { accountTransactions, recurring, filters, settings } = useExpense();
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === 'month' ? 'month' : 'week'));
  const isThisMonth = month === today.slice(0, 7);
  const [weekDate, setWeekDate] = useState(isThisMonth ? today : monthEnd(month));
  const [selected, setSelected] = useState<string | null>(null);

  const spending = useMemo(() => spendByDay(accountTransactions), [accountTransactions]);
  const week = weekOf(weekDate);
  const cells = view === 'week' ? week : monthDays(month);
  const dates = cells.filter((d): d is string => d !== null);
  const last = dates[dates.length - 1];
  const bills = useMemo(
    () => billsByDay(recurring.filter((r) => filters.accountId === 'all' || r.accountId === filters.accountId), today, last),
    [recurring, filters.accountId, today, last]
  );

  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);
  const spentOn = (date: string) => spending.get(date) ?? 0;
  const total = dates.reduce((sum, d) => sum + spentOn(d), 0);
  const most = Math.max(...dates.map(spentOn));
  const range =
    view === 'month' ? monthLabel(month) : `${day(week[0], 'd MMM')} – ${day(week[6], 'd MMM')}`;

  const chooseView = (next: View) => {
    localStorage.setItem(VIEW_KEY, next);
    setView(next);
    setSelected(null);
  };
  const moveWeek = (weeks: number) => {
    setWeekDate(format(addDays(parseISO(weekDate), weeks * 7), 'yyyy-MM-dd'));
    setSelected(null);
  };
  const describe = (date: string) => {
    const due = bills.get(date);
    return `${day(date, 'EEEE, d MMMM')}: ${money(spentOn(date))} spent${due ? `. Due: ${due.map((b) => b.title).join(', ')}` : ''}`;
  };
  const dayButton = (date: string) => ({
    type: 'button' as const,
    onClick: () => setSelected(selected === date ? null : date),
    'aria-label': describe(date),
    'aria-pressed': selected === date,
    title: describe(date),
  });
  const dot = (date: string, className = '') => (
    <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${bills.has(date) ? 'bg-warn' : ''} ${className}`} />
  );

  const dayTransactions = selected ? accountTransactions.filter((t) => t.date === selected && t.type === 'expense' && !t.loan) : [];
  const dayBills = (selected && bills.get(selected)) || [];

  return (
    <section aria-labelledby="daily-spend-title" className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 id="daily-spend-title" className="text-base font-semibold text-fg tracking-tight">Spending by day</h3>
          <p aria-live="polite" className="text-xs text-fg-muted">
            {range}: <span className="font-semibold text-fg">{money(total)}</span>
          </p>
        </div>
        <div role="group" aria-label="Show spending by" className="flex gap-1 p-1 rounded-full bg-muted">
          {VIEWS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => chooseView(id)}
              aria-pressed={view === id}
              className={`min-h-[36px] px-4 rounded-full text-sm font-medium transition-colors ${
                view === id ? 'bg-hero text-hero-fg' : 'text-fg-muted hover:text-fg'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === 'week' ? (
        <div className="mt-4 flex items-center gap-1">
          <button type="button" onClick={() => moveWeek(-1)} aria-label="Earlier week" className="icon-btn -ml-2 flex-shrink-0">
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <div className="flex-1 min-w-0 grid grid-cols-7 gap-1 sm:gap-3">
            {week.map((date, i) => (
              <button
                key={date}
                {...dayButton(date)}
                className={`min-w-0 pt-1 pb-1.5 rounded-xl flex flex-col items-center transition-colors ${selected === date ? 'bg-strong' : 'hover:bg-muted'}`}
              >
                <span className="h-28 w-full flex flex-col items-center justify-end gap-1">
                  {spentOn(date) > 0 && (
                    <>
                      <span className="text-xs font-medium text-fg-muted">{formatAxisAmount(Math.round(spentOn(date)), settings.currency.code)}</span>
                      <span className="w-full max-w-[28px] min-h-[4px] rounded-t bg-accent" style={{ height: `${(spentOn(date) / most) * 80}%` }} />
                    </>
                  )}
                </span>
                <span className="w-full border-t border-line-strong" />
                <span className={`mt-1.5 text-xs ${date === today ? 'font-bold text-accent-text' : 'text-fg-muted'}`}>{WEEKDAYS[i]}</span>
                {dot(date, 'mt-1')}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => moveWeek(1)}
            disabled={week[6] >= today}
            aria-label="Later week"
            className="icon-btn -mr-2 flex-shrink-0 disabled:opacity-40"
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="mt-4 max-w-xl mx-auto">
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {WEEKDAYS.map((name) => (
              <span key={name} aria-hidden="true" className="text-center text-xs font-medium text-fg-muted">{name}</span>
            ))}
            {cells.map((date, i) =>
              date === null ? (
                <span key={`blank-${i}`} />
              ) : (
                <button
                  key={date}
                  {...dayButton(date)}
                  className={`relative h-11 rounded-lg text-xs font-medium ${SHADES[spentOn(date) > 0 ? Math.ceil((spentOn(date) / most) * 3) : 0]} ${
                    selected === date ? 'ring-2 ring-offset-2 ring-offset-surface ring-accent-vivid' : ''
                  } ${date === today ? 'font-bold underline underline-offset-2' : ''}`}
                >
                  {Number(date.slice(8))}
                  {bills.has(date) && dot(date, 'absolute top-1 right-1')}
                </button>
              )
            )}
          </div>
          <div aria-hidden="true" className="mt-3 flex items-center gap-1.5 text-xs text-fg-muted">
            Less
            {SHADES.map((shade) => <span key={shade} className={`w-4 h-4 rounded ${shade}`} />)}
            More
          </div>
        </div>
      )}
      {bills.size > 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-fg-muted">
          <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-warn" /> A bill is due
        </p>
      )}

      {selected && (
        <div role="region" aria-label={`Details for ${day(selected, 'd MMMM')}`} className="mt-4 pt-4 border-t border-line">
          <p className="text-sm font-semibold text-fg">
            {day(selected, 'EEEE, d MMMM')} · {money(spentOn(selected))}
          </p>
          {dayBills.map((bill) => (
            <p key={bill.id} className="mt-2 text-sm text-warn-text">
              {bill.title} is due: {money(bill.amount)}
            </p>
          ))}
          {dayTransactions.length > 0 ? (
            <div className="mt-2 max-h-72 overflow-y-auto divide-y divide-line">{dayTransactions.map(renderTransaction)}</div>
          ) : (
            dayBills.length === 0 && <p className="mt-2 text-sm text-fg-muted">Nothing was spent on this day.</p>
          )}
        </div>
      )}
    </section>
  );
};
