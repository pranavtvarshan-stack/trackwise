import React, { useState } from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { EntryType } from '../../types';
import { CsvRow, RowOverride, RowStatus } from '../../utils/csvImport';
import { formatCurrency } from '../../utils/formatters';

interface CsvPreviewTableProps {
  rows: CsvRow[];
  onChange: (index: number, change: RowOverride) => void;
}

type Filter = 'all' | 'attention' | 'duplicates' | 'ignored';

const PAGE_SIZE = 100;

const STATUS: Record<RowStatus, { label: string; className: string }> = {
  ready: { label: 'Ready', className: 'text-emerald-700 dark:text-emerald-400' },
  duplicate: { label: 'Already added', className: 'text-slate-500 dark:text-slate-400' },
  invalid_date: { label: 'Date not recognised', className: 'text-rose-700 dark:text-rose-400' },
  invalid_amount: { label: 'Amount not recognised', className: 'text-rose-700 dark:text-rose-400' },
  needs_type: { label: 'Income or expense?', className: 'text-amber-700 dark:text-amber-400' },
  blank: { label: 'No date or amount', className: 'text-slate-400' },
};

export const CsvPreviewTable: React.FC<CsvPreviewTableProps> = ({ rows, onChange }) => {
  const { settings } = useExpense();
  const [filter, setFilter] = useState<Filter>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const isProblem = (r: CsvRow) => ['invalid_date', 'invalid_amount', 'needs_type'].includes(r.status);
  const groups: Record<Filter, CsvRow[]> = {
    all: rows.filter((r) => r.status !== 'blank'),
    attention: rows.filter(isProblem),
    duplicates: rows.filter((r) => r.status === 'duplicate'),
    ignored: rows.filter((r) => r.status === 'blank'),
  };
  const tabs: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'attention', label: 'Needs attention' },
    { id: 'duplicates', label: 'Already added' },
    { id: 'ignored', label: 'Ignored' },
  ];
  const visible = groups[filter];

  return (
    <div>
      <div className="flex gap-1.5 mb-2 overflow-x-auto no-scrollbar">
        {tabs
          .filter((t) => t.id === 'all' || t.id === filter || groups[t.id].length > 0)
          .map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={filter === t.id}
              onClick={() => {
                setFilter(t.id);
                setLimit(PAGE_SIZE);
              }}
              className={`px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap ${
                filter === t.id
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label} ({groups[t.id].length})
            </button>
          ))}
      </div>

      <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
            <tr>
              <th className="p-2.5">Import</th>
              <th className="p-2.5">Date</th>
              <th className="p-2.5">Description</th>
              <th className="p-2.5">Type</th>
              <th className="p-2.5 text-right">Amount</th>
              <th className="p-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {visible.slice(0, limit).map((row) => {
              const isSkipped = !row.selected && !row.unresolved;
              const canInclude = row.status !== 'invalid_amount' && row.status !== 'blank';
              return (
                <tr
                  key={row.index}
                  className={row.unresolved ? 'bg-rose-50/60 dark:bg-rose-950/30' : isSkipped ? 'opacity-60' : ''}
                >
                  <td className="p-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Import ${row.title}`}
                      checked={row.selected || row.unresolved}
                      disabled={!canInclude && !row.unresolved}
                      onChange={(e) => onChange(row.index, { include: e.target.checked })}
                      className="w-4 h-4"
                    />
                  </td>
                  <td className="p-2.5 whitespace-nowrap">
                    {row.status === 'invalid_date' ? (
                      <span className="flex flex-col gap-1">
                        <span className="text-rose-700 dark:text-rose-400 font-semibold">{row.rawDate || '(empty)'}</span>
                        <input
                          type="date"
                          aria-label={`Correct date for ${row.title}`}
                          onChange={(e) => onChange(row.index, { date: e.target.value })}
                          className="p-1 bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 rounded-lg text-slate-800 dark:text-white"
                        />
                      </span>
                    ) : (
                      row.date ?? row.rawDate
                    )}
                  </td>
                  <td className="p-2.5 min-w-[160px] max-w-[280px]">
                    <span className="block font-semibold text-slate-800 dark:text-slate-200 truncate" title={row.title}>
                      {row.title}
                    </span>
                    {row.reference && <span className="block text-[10px] text-slate-400 truncate">Ref: {row.reference}</span>}
                  </td>
                  <td className="p-2.5">
                    <select
                      aria-label={`Type for ${row.title}`}
                      value={row.type ?? ''}
                      disabled={row.status === 'blank' || row.status === 'invalid_amount'}
                      onChange={(e) => onChange(row.index, { type: e.target.value as EntryType })}
                      className={`p-1 rounded-lg border bg-white dark:bg-slate-900 font-semibold ${
                        row.type === null
                          ? 'border-amber-400 text-amber-700 dark:text-amber-400'
                          : row.type === 'income'
                          ? 'border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-400'
                          : 'border-slate-200 dark:border-slate-700 text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      <option value="" disabled>Choose</option>
                      <option value="expense">Expense</option>
                      <option value="income">Income</option>
                    </select>
                  </td>
                  <td className="p-2.5 text-right font-bold text-slate-900 dark:text-white whitespace-nowrap">
                    {row.amount === null ? row.rawAmount || '(empty)' : formatCurrency(row.amount, settings.currency)}
                  </td>
                  <td className={`p-2.5 font-semibold whitespace-nowrap ${STATUS[row.status].className}`}>
                    {STATUS[row.status].label}
                    {isSkipped && row.status !== 'blank' && ' · skipped'}
                  </td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-slate-400">No rows here</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {visible.length > limit && (
        <button
          type="button"
          onClick={() => setLimit(limit + PAGE_SIZE)}
          className="mt-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
        >
          Show {Math.min(PAGE_SIZE, visible.length - limit)} more of {visible.length - limit}
        </button>
      )}
    </div>
  );
};
