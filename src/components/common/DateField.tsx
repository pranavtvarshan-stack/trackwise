import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addDays, addMonths, addYears, endOfWeek, format, isSameMonth, isValid, parseISO, setMonth, startOfMonth, startOfWeek,
} from 'date-fns';
import { formatDate } from '../../utils/formatters';
import { FIELD_CLASS } from './formStyles';
import { useEscape } from './useEscape';

const iso = (d: Date) => format(d, 'yyyy-MM-dd');
const WIDTH = 320;
const HEIGHT = 440; // a little more than it really is
const GAP = 8;
const MONTHS = Array.from({ length: 12 }, (_, i) => format(new Date(2026, i, 1), 'MMM'));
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
  const [view, setView] = useState<'days' | 'months'>('days');
  const panel = useRef<HTMLDivElement>(null);
  // The arrow keys move the focus. The month buttons keep it where it is.
  const moveFocus = useRef(true);
  useEscape(onClose);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    panel.current?.querySelector<HTMLElement>('[data-active="true"]')?.focus();
  }, [active, view]);

  const go = (date: Date) => {
    moveFocus.current = true;
    setActive(date);
  };
  const step = (by: 1 | -1) => setActive((d) => (view === 'days' ? addMonths(d, by) : addYears(d, by)));
  const show = (next: 'days' | 'months') => {
    moveFocus.current = true;
    setView(next);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation(); // the app's own shortcuts stay off while the calendar is open
    if (e.key === 'Tab') {
      const items = [...panel.current!.querySelectorAll<HTMLElement>('button:not([tabindex="-1"])')];
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0]).focus();
      }
      return;
    }
    if (!(e.target as HTMLElement).hasAttribute('data-active')) return;
    const months = view === 'months';
    const moves: Record<string, () => Date> = {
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

  const first = startOfWeek(startOfMonth(active));
  // Always six weeks, so the size does not jump between months
  const weeks = Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(first, w * 7 + d)));

  // Below the field, or above it if there is no room. Never outside the window or under its scrollbar.
  const below = anchor.bottom + 6;
  const top = below + HEIGHT + GAP <= window.innerHeight ? below : Math.max(GAP, Math.min(anchor.top - 6, window.innerHeight - GAP) - HEIGHT);
  const left = Math.max(GAP, Math.min(anchor.left, document.documentElement.clientWidth - WIDTH - GAP));

  return createPortal(
    <div
      className="fixed inset-0 z-[60] max-sm:flex max-sm:items-end max-sm:bg-black/50 animate-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={`Choose ${label.toLowerCase()}`}
        onKeyDown={onKeyDown}
        style={{ '--x': `${left}px`, '--y': `${top}px` } as React.CSSProperties}
        className="w-full max-h-[calc(100dvh-16px)] overflow-y-auto p-4 bg-surface border border-line shadow-overlay rounded-t-3xl animate-sheet sm:absolute sm:left-[var(--x)] sm:top-[var(--y)] sm:w-[320px] sm:rounded-3xl sm:border-line-strong"
      >
        <div className="flex items-center justify-between gap-1 mb-2">
          <button type="button" onClick={() => step(-1)} aria-label={view === 'days' ? 'Previous month' : 'Previous year'} className="icon-btn">
            <ChevronLeft size={19} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => show(view === 'days' ? 'months' : 'days')}
            aria-expanded={view === 'months'}
            aria-label={view === 'days' ? `${format(active, 'MMMM yyyy')}, choose another month` : `${format(active, 'yyyy')}, back to days`}
            className="min-h-[44px] px-3 rounded-full flex items-center gap-1.5 text-base font-bold text-fg hover:bg-muted transition-colors"
          >
            <span aria-live="polite">{format(active, view === 'days' ? 'MMMM yyyy' : 'yyyy')}</span>
            <ChevronDown size={16} aria-hidden="true" className={`text-fg-muted transition-transform ${view === 'months' ? 'rotate-180' : ''}`} />
          </button>
          <button type="button" onClick={() => step(1)} aria-label={view === 'days' ? 'Next month' : 'Next year'} className="icon-btn">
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
        <div className="pb-safe" />
      </div>
    </div>,
    document.body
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
