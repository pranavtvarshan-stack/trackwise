import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { format } from 'date-fns';
import { monthLabel } from '../../utils/period';
import { AnchoredPanel } from './AnchoredPanel';

interface MonthPickerProps {
  /** YYYY-MM, or null when the period is not one month. */
  value: string | null;
  /** The month was picked here, so the button shows its name. */
  isActive: boolean;
  onChange: (month: string) => void;
  className?: string;
}

const Months: React.FC<{ value: string | null; anchor: DOMRect; onPick: (month: string) => void; onClose: () => void }> = ({
  value,
  anchor,
  onPick,
  onClose,
}) => {
  const current = format(new Date(), 'yyyy-MM');
  const thisYear = Number(current.slice(0, 4));
  const [year, setYear] = useState(Number((value ?? current).slice(0, 4)));
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[aria-pressed="true"], [aria-current]')?.focus();
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
    const months = [...panel.current!.querySelectorAll<HTMLButtonElement>('[data-month]')];
    const at = months.indexOf(e.target as HTMLButtonElement);
    if (!step || at < 0) return;
    e.preventDefault();
    const next = months[at + step];
    if (next && !next.disabled) next.focus();
  };

  return (
    <AnchoredPanel ref={panel} label="Choose a month" anchor={anchor} height={330} onClose={onClose} onKeyDown={onKeyDown}>
      <div className="flex items-center justify-between gap-1 mb-2">
        <button type="button" onClick={() => setYear(year - 1)} disabled={year <= 1970} aria-label="Previous year" className="icon-btn disabled:opacity-40">
          <ChevronLeft size={19} aria-hidden="true" />
        </button>
        <span aria-live="polite" className="text-base font-bold text-fg">{year}</span>
        <button type="button" onClick={() => setYear(year + 1)} disabled={year >= thisYear} aria-label="Next year" className="icon-btn disabled:opacity-40">
          <ChevronRight size={19} aria-hidden="true" />
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2 py-2">
        {Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).map((month) => {
          const isChosen = month === value;
          return (
            <button
              key={month}
              type="button"
              data-month={month}
              disabled={month > current}
              aria-pressed={isChosen}
              aria-current={month === current ? 'date' : undefined}
              aria-label={format(new Date(year, Number(month.slice(5)) - 1, 1), 'MMMM yyyy')}
              onClick={() => onPick(month)}
              className={`h-12 rounded-xl text-sm font-semibold transition-colors disabled:opacity-40 ${
                isChosen
                  ? 'bg-accent text-white'
                  : month === current
                    ? 'bg-accent-soft text-accent-text ring-1 ring-inset ring-accent-line'
                    : 'text-fg enabled:hover:bg-muted'
              }`}
            >
              {monthLabel(month, 'MMM')}
            </button>
          );
        })}
      </div>
      <div className="mt-2 pt-2 border-t border-line flex items-center justify-between gap-2">
        <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">Cancel</button>
        <button type="button" onClick={() => onPick(current)} className="btn btn-secondary">This month</button>
      </div>
    </AnchoredPanel>
  );
};

/** Opens a list of months and shows any one of them. */
export const MonthPicker: React.FC<MonthPickerProps> = ({ value, isActive, onChange, className = '' }) => {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setAnchor(null);
    button.current?.focus();
  };
  const name = isActive && value ? monthLabel(value) : null;

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        aria-label={name ? `Month: ${name}. Pick another` : 'Pick a month'}
        onClick={() => setAnchor(button.current!.getBoundingClientRect())}
        className={`h-11 px-4 rounded-full border flex items-center justify-center gap-2 text-sm font-medium whitespace-nowrap transition-colors ${
          name ? 'bg-hero border-hero text-hero-fg' : 'bg-surface border-line-strong text-fg-muted hover:text-fg'
        } ${className}`}
      >
        <CalendarDays size={16} aria-hidden="true" />
        {name ?? 'Pick a month'}
      </button>
      {anchor && (
        <Months
          value={value}
          anchor={anchor}
          onPick={(month) => {
            onChange(month);
            close();
          }}
          onClose={close}
        />
      )}
    </>
  );
};
