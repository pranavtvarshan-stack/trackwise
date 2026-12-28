import { addMonths, endOfMonth, format, parseISO } from 'date-fns';
import { DateRangePreset, FilterState } from '../types';

type Period = Pick<FilterState, 'dateRange' | 'customStartDate' | 'customEndDate'>;

export const PERIODS: { id: DateRangePreset; label: string }[] = [
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'this_year', label: 'This Year' },
  { id: 'all', label: 'All Time' },
];

const previousMonth = (today: string): string => format(addMonths(parseISO(`${today.slice(0, 7)}-01`), -1), 'yyyy-MM');

export const monthEnd = (month: string): string => format(endOfMonth(parseISO(`${month}-01`)), 'yyyy-MM-dd');

export const monthLabel = (month: string, style: 'MMM' | 'MMM yyyy' = 'MMM yyyy'): string => format(parseISO(`${month}-01`), style);

/** The filter for one month. The two nearest ones use the ready-made periods, which move on with the calendar. */
export function periodForMonth(month: string, today: string): Period {
  if (month === today.slice(0, 7)) return { dateRange: 'this_month' };
  if (month === previousMonth(today)) return { dateRange: 'last_month' };
  return { dateRange: 'custom', customStartDate: `${month}-01`, customEndDate: monthEnd(month) };
}

/** The month (YYYY-MM) the period covers exactly, or null for any other period. */
export function monthOfPeriod({ dateRange, customStartDate, customEndDate }: Period, today: string): string | null {
  if (dateRange === 'this_month') return today.slice(0, 7);
  if (dateRange === 'last_month') return previousMonth(today);
  if (dateRange !== 'custom' || !customStartDate?.endsWith('-01') || !customEndDate) return null;
  const month = customStartDate.slice(0, 7);
  return monthEnd(month) === customEndDate ? month : null;
}

export function periodLabel(period: Period, today: string): string {
  const preset = PERIODS.find((p) => p.id === period.dateRange);
  if (preset) return preset.label;
  const month = monthOfPeriod(period, today);
  return month ? monthLabel(month) : 'Custom Range';
}
