import React from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { RecurringTransaction } from '../../types';
import { formatCurrency, formatDateDisplay } from '../../utils/formatters';
import { Dialog } from '../common/Dialog';

interface CatchUpDialogProps {
  items: { item: RecurringTransaction; dates: string[] }[];
  onChoose: (mode: 'one' | 'all') => void;
  onClose: () => void;
}

/** Asks how much to log when something has been due more than once. */
export const CatchUpDialog: React.FC<CatchUpDialogProps> = ({ items, onChoose, onClose }) => {
  const { settings } = useExpense();
  const total = items.reduce((sum, i) => sum + i.dates.length, 0);
  const isSingle = items.length === 1;
  const plural = (n: number) => `${n} transaction${n === 1 ? '' : 's'}`;

  return (
    <Dialog title={isSingle ? `${items[0].item.title} is overdue` : 'Some items are overdue'} onClose={onClose}>
      <ul className="divide-y divide-line max-h-60 overflow-y-auto">
        {items.map(({ item, dates }) => (
          <li key={item.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0">
              <span className="block font-semibold text-fg truncate">{item.title}</span>
              <span className="block text-xs text-fg-muted">
                {dates.length === 1 ? '1 cycle due' : `${dates.length} cycles due`}, since {formatDateDisplay(dates[0])}
              </span>
            </span>
            <span className="font-semibold text-fg flex-shrink-0">
              {formatCurrency(item.amount, settings.currency, settings.showDecimals)}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-fg-muted">
        Each cycle is logged on its own due date. Choose one cycle if you missed or already added the others.
      </p>
      <div className="grid gap-2">
        <button type="button" onClick={() => onChoose('all')} className="btn btn-primary">
          Catch up all overdue cycles ({plural(total)})
        </button>
        <button type="button" onClick={() => onChoose('one')} className="btn btn-secondary">
          {isSingle ? 'Log 1 cycle' : `Log 1 cycle of each (${plural(items.length)})`}
        </button>
      </div>
    </Dialog>
  );
};
