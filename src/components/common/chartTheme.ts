import { areAmountsHidden } from '../../utils/formatters';

/** Shared chart styling. CSS variables make charts follow the light and dark themes by themselves. */
export const CHART_COLORS = {
  income: 'rgb(var(--income-vivid))',
  expense: 'rgb(var(--expense-vivid))',
  accent: 'rgb(var(--accent-vivid))',
  surface: 'rgb(var(--surface))',
};

export const AXIS_PROPS = {
  stroke: 'rgb(var(--line-strong))',
  tick: { fill: 'rgb(var(--fg-subtle))', fontSize: 12 },
  tickLine: false,
  axisLine: false,
};

export const GRID_PROPS = { stroke: 'rgb(var(--line))', vertical: false };

const text = { color: 'rgb(var(--fg))', fontSize: '13px' };

export const TOOLTIP_PROPS = {
  cursor: { fill: 'rgb(var(--fg) / 0.05)' },
  itemStyle: { ...text, fontWeight: 600 },
  labelStyle: { ...text, color: 'rgb(var(--fg-muted))' },
  contentStyle: {
    ...text,
    borderRadius: '10px',
    background: 'rgb(var(--surface))',
    border: '1px solid rgb(var(--line-strong))',
    boxShadow: '0 8px 24px -8px rgb(var(--shadow) / 0.25)',
  },
};

/** Short axis labels: 2500 → 2.5k, then 1.5L and 2Cr for rupees, or 1.5M and 2B for other currencies. */
export function formatAxisAmount(value: number, currencyCode = 'INR'): string {
  if (areAmountsHidden()) return '••';
  const units: [number, string][] =
    currencyCode === 'INR' ? [[1e7, 'Cr'], [1e5, 'L'], [1e3, 'k']] : [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']];
  const unit = units.find(([size]) => Math.abs(value) >= size);
  return unit ? `${Math.round((value / unit[0]) * 10) / 10}${unit[1]}` : String(value);
}

/** Charts draw immediately for people who have asked for less motion. */
export const animateCharts = (): boolean =>
  typeof window === 'undefined' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
