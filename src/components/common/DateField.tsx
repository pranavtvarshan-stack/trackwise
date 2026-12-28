import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addDays, addMonths, addYears, endOfWeek, format, isSameMonth, isValid, parseISO, setMonth, startOfMonth, startOfWeek,
} from 'date-fns';
import { formatDate } from '../../utils/formatters';
import { AnchoredPanel } from './AnchoredPanel';
import { FIELD_CLASS } from './formStyles';

const iso = (d: Date) => format(d, 'yyyy-MM-dd');
const YEARS_SHOWN = 12;
const MONTHS = Array.from({ length: 12 }, (_, i) => format(new Date(2026, i, 1), 'MMM'));
type View = 'days' | 'months' | 'years';
/** The button above the calendar goes up one level, and from the years back to the months. */
const NEXT_VIEW: Record<View, View> = { days: 'months', months: 'years', years: 'months' };
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface DateFieldProps {
  id?: string;
  /** Names the field for screen readers. */
  label: string;
  value: string; // YYYY-MM-DD, or ''
  onChange: (value: string) => void;
  canClear?: boolean;
  className?: string;
}

interface CalendarProps extends Pick<DateFieldProps, 'label' | 'value' | 'canClear'> {
  anchor: DOMRect;
  onPick: (value: string) => void;
  onClose: () => void;
}

const Calendar: React.FC<CalendarProps> = ({ label, value, canClear, anchor, onPick, onClose }) => {
  const today = iso(new Date());
  const chosen = parseISO(value);
  /** The day the arrow keys are on. Its month is the one shown. */
  const [active, setActive] = useState(isValid(chosen) ? chosen : parseISO(today));
  const [view, setView] = useState<View>('days');
  const panel = useRef<HTMLDivElement>(null);
  // The arrow keys move the focus. The month buttons keep it where it is.
  const moveFocus = useRef(true);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    panel.current?.querySelector<HTMLElement>('[data-active="true"]')?.focus();
  }, [active, view]);

  const go = (date: Date) => {
    moveFocus.current = true;
    setActive(date);
  };
  const step = (by: 1 | -1) => setActive((d) => (view === 'days' ? addMonths(d, by) : addYears(d, view === 'months' ? by : by * YEARS_SHOWN)));
  const show = (next: View) => {
    moveFocus.current = true;
    setView(next);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!(e.target as HTMLElement).hasAttribute('data-active')) return;
    const months = view === 'months';
    const years = (by: number) => () => addYears(active, by);
    const moves: Record<string, () => Date> = view === 'years' ? {
      ArrowLeft: years(-1), ArrowRight: years(1), ArrowUp: years(-3), ArrowDown: years(3), PageUp: years(-YEARS_SHOWN), PageDown: years(YEARS_SHOWN),
    } : {
      ArrowLeft: () => (months ? addMonths(active, -1) : addDays(active, -1)),
      ArrowRight: () => (months ? addMonths(active, 1) : addDays(active, 1)),
      ArrowUp: () => (months ? addMonths(active, -3) : addDays(active, -7)),
      ArrowDown: () => (months ? addMonths(active, 3) : addDays(active, 7)),
      PageUp: () => (months ? addYears(active, -1) : addMonths(active, -1)),
      PageDown: () => (months ? addYears(active, 1) : addMonths(active, 1)),
      Home: () => (months ? setMonth(active, 0) : startOfWeek(active)),
      End: () => (months ? setMonth(active, 11) : endOfWeek(active)),
    };
    if (!moves[e.key]) return;
    e.preventDefault();
    go(moves[e.key]());
  };

  const firstYear = active.getFullYear() - (active.getFullYear() % YEARS_SHOWN);
  const yearsLabel = `${firstYear} – ${firstYear + YEARS_SHOWN - 1}`;
  const first = startOfWeek(startOfMonth(active));
  // Always six weeks, so the size does not jump between months
  const weeks = Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(first, w * 7 + d)));

  return (
    <AnchoredPanel ref={panel} label={`Choose ${label.toLowerCase()}`} anchor={anchor} height={440} onClose={onClose} onKeyDown={onKeyDown}>
      <div className="flex items-center justify-between gap-1 mb-2">
        <button type="button" onClick={() => step(-1)} aria-label={{ days: 'Previous month', months: 'Previous year', years: 'Earlier years' }[view]} className="icon-btn">
          <ChevronLeft size={19} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => show(NEXT_VIEW[view])}
          aria-expanded={view !== 'days'}
          aria-label={view === 'days' ? `${format(active, 'MMMM yyyy')}, choose another month` : view === 'months' ? `${format(active, 'yyyy')}, choose another year` : `${yearsLabel}, back to months`}
          className="min-h-[44px] px-3 rounded-full flex items-center gap-1.5 text-base font-bold text-fg hover:bg-muted transition-colors"
        >
          <span aria-live="polite">{view === 'years' ? yearsLabel : format(active, view === 'days' ? 'MMMM yyyy' : 'yyyy')}</span>
          <ChevronDown size={16} aria-hidden="true" className={`text-fg-muted transition-transform ${view === 'years' ? 'rotate-180' : ''}`} />
        </button>
        <button type="button" onClick={() => step(1)} aria-label={{ days: 'Next month', months: 'Next year', years: 'Later years' }[view]} className="icon-btn">
          <ChevronRight size={19} aria-hidden="true" />
        </button>
      </div>

      {view === 'days' ? (
        <div role="grid" aria-label={format(active, 'MMMM yyyy')}>
          <div role="row" className="grid grid-cols-7 mb-1">
            {WEEKDAYS.map((day) => (
              <span key={day} role="columnheader" aria-label={day} className="py-1 text-center text-xs font-semibold text-fg-muted">
                {day.slice(0, 2)}
              </span>
            ))}
          </div>
          {weeks.map((week) => (
            <div key={iso(week[0])} role="row" className="grid grid-cols-7">
              {week.map((day) => {
                const key = iso(day);
                const isChosen = key === value;
                const isActive = key === iso(active);
                return (
                  <span key={key} role="gridcell" aria-selected={isChosen} className="flex justify-center py-0.5">
                    <button
                      type="button"
                      data-active={isActive}
                      tabIndex={isActive ? 0 : -1}
                      onClick={() => onPick(key)}
                      aria-label={`${format(day, 'EEEE, d MMMM yyyy')}${key === today ? ', today' : ''}`}
                      aria-current={key === today ? 'date' : undefined}
                      className={`w-full max-w-[44px] h-10 rounded-xl text-sm transition-colors ${
                        isChosen
                          ? 'bg-accent text-white font-bold'
                          : `hover:bg-muted ${isSameMonth(day, active) ? 'text-fg font-medium' : 'text-fg-subtle'} ${
                              key === today ? 'bg-accent-soft !text-accent-text !font-bold ring-1 ring-inset ring-accent-line' : ''
                            }`
                      }`}
                    >
                      {format(day, 'd')}
                    </button>
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      ) : view === 'years' ? (
        <div className="grid grid-cols-3 gap-2 py-2">
          {Array.from({ length: YEARS_SHOWN }, (_, i) => firstYear + i).map((year) => {
            const isActive = active.getFullYear() === year;
            return (
              <button
                key={year}
                type="button"
                data-active={isActive}
                tabIndex={isActive ? 0 : -1}
                aria-pressed={isActive}
                onClick={() => {
                  setActive(addYears(active, year - active.getFullYear()));
                  show('months');
                }}
                className={`h-14 rounded-xl text-sm font-semibold transition-colors ${isActive ? 'bg-accent text-white' : 'text-fg hover:bg-muted'}`}
              >
                {year}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2 py-2">
          {MONTHS.map((name, i) => {
            const isActive = active.getMonth() === i;
            return (
              <button
                key={name}
                type="button"
                data-active={isActive}
                tabIndex={isActive ? 0 : -1}
                aria-pressed={isActive}
                onClick={() => {
                  setActive(setMonth(active, i));
                  show('days');
                }}
                className={`h-14 rounded-xl text-sm font-semibold transition-colors ${isActive ? 'bg-accent text-white' : 'text-fg hover:bg-muted'}`}
              >
                {name}
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-2 pt-2 border-t border-line flex items-center justify-between gap-2">
        {canClear && value ? (
          <button type="button" onClick={() => onPick('')} className="btn text-fg-muted hover:text-fg hover:bg-muted">Clear</button>
        ) : (
          <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">Cancel</button>
        )}
        <button type="button" onClick={() => onPick(today)} className="btn btn-secondary">Today</button>
      </div>
    </AnchoredPanel>
  );
};

/** A date with the app's own calendar: under the field on a computer, at the bottom of the screen on a phone. */
export const DateField: React.FC<DateFieldProps> = ({ id, label, value, onChange, canClear, className = FIELD_CLASS }) => {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const shown = value ? formatDate(value) : 'Choose a date';

  const close = () => {
    setAnchor(null);
    button.current?.focus();
  };

  return (
    <>
      <button
        ref={button}
        id={id}
        type="button"
        data-date={value}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        aria-label={`${label}: ${shown}`}
        onClick={() => setAnchor(button.current!.getBoundingClientRect())}
        className={`${className} flex items-center justify-between gap-2 text-left`}
      >
        <span className={`truncate ${value ? '' : 'text-fg-subtle'}`}>{shown}</span>
        <CalendarDays size={17} aria-hidden="true" className="flex-shrink-0 text-fg-muted" />
      </button>
      {anchor && (
        <Calendar
          label={label}
          value={value}
          canClear={canClear}
          anchor={anchor}
          onPick={(next) => {
            onChange(next);
            close();
          }}
          onClose={close}
        />
      )}
    </>
  );
};
