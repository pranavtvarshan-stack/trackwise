import React, { useState } from 'react';
import { format } from 'date-fns';
import { RecurringTransaction } from '../../types';
import { formatDate } from '../../utils/formatters';
import { isFinished, skipChanges } from '../../utils/recurring';
import { Dialog } from '../common/Dialog';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';

interface SkipDialogProps {
  item: RecurringTransaction;
  onSkip: (cycles: number) => void;
  onClose: () => void;
}

const UNITS = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };
const MAX_SKIP = 99;

export const SkipDialog: React.FC<SkipDialogProps> = ({ item, onSkip, onClose }) => {
  const [text, setText] = useState('1');
  const cycles = Number(text);
  const isValid = Number.isInteger(cycles) && cycles >= 1 && cycles <= MAX_SKIP;
  const next = isValid ? skipChanges(item, cycles).nextDueDate : '';
  const endsHere = isValid && isFinished({ ...item, nextDueDate: next });
  const unit = UNITS[item.frequency];

  return (
    <Dialog title={`Skip ${item.title}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (isValid) onSkip(cycles);
        }}
        className="space-y-4"
      >
        <div>
          <label htmlFor="skip-cycles" className={LABEL_CLASS}>How many {unit}s to skip</label>
          <div className="flex gap-2">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setText(String(n))}
                aria-pressed={cycles === n}
                aria-label={`Skip ${n}`}
                className={`w-11 min-h-[44px] rounded-xl border text-sm font-semibold transition-colors ${
                  cycles === n ? 'border-accent-vivid bg-accent-soft text-accent-text' : 'border-line-strong bg-surface text-fg hover:bg-muted'
                }`}
              >
                {n}
              </button>
            ))}
            <input
              id="skip-cycles"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_SKIP}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className={`${FIELD_CLASS} flex-1 min-w-0`}
            />
          </div>
        </div>
        <p role="status" className="p-3 rounded-xl bg-muted text-sm text-fg">
          {!isValid ? (
            `Enter a number from 1 to ${MAX_SKIP}.`
          ) : endsHere ? (
            'That is past its end date, so there will be no more payments.'
          ) : (
            <>
              Next due on <strong>{formatDate(next)}</strong>.{' '}
              {next <= format(new Date(), 'yyyy-MM-dd') ? 'It was overdue, so it will still be due.' : 'You will be reminded here 3 days before.'}
            </>
          )}
        </p>
        {item.paymentsLeft !== undefined && (
          <p className="text-xs text-fg-muted">The {item.paymentsLeft} payments left stay the same, so it ends later.</p>
        )}
        <p className="text-xs text-fg-muted">
          Nothing is logged. This does not stop a real autopay, so cancel that with your bank or the company.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn text-fg-muted hover:text-fg hover:bg-muted">Cancel</button>
          <button type="submit" disabled={!isValid} className="btn btn-primary disabled:opacity-50">Skip</button>
        </div>
      </form>
    </Dialog>
  );
};
