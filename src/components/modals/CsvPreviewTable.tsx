import React, { useState } from 'react';
import { DateField } from '../common/DateField';
import { ArrowRightLeft, WandSparkles } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { EntryType } from '../../types';
import { isUsableAccount } from '../../utils/accounts';
import { CsvRow, RowOverride, RowStatus } from '../../utils/csvImport';
import { formatCurrencyExact } from '../../utils/formatters';
import { optionDot } from '../common/optionDot';

interface CsvPreviewTableProps {
  rows: CsvRow[];
  onChange: (index: number, change: RowOverride) => void;
  /** The account the statement is for. */
  accountId: string;
  defaultCategoryIds: Record<EntryType, string>;
  onAddRule: (row: CsvRow, categoryId: string) => void;
}

type Filter = 'all' | 'attention' | 'transfers' | 'duplicates' | 'ignored';

const PAGE_SIZE = 100;

const STATUS: Record<RowStatus, { label: string; className: string }> = {
  ready: { label: 'Ready', className: 'text-income-text' },
  duplicate: { label: 'Already added', className: 'text-fg-muted' },
  invalid_date: { label: 'Date not recognised', className: 'text-expense-text' },
  invalid_amount: { label: 'Amount not recognised', className: 'text-expense-text' },
  needs_type: { label: 'Income or expense?', className: 'text-warn-text' },
  needs_account: { label: 'Which other account?', className: 'text-warn-text' },
  blank: { label: 'No date or amount', className: 'text-fg-subtle' },
};

export const CsvPreviewTable: React.FC<CsvPreviewTableProps> = ({
  rows,
  onChange,
  accountId,
  defaultCategoryIds,
  onAddRule,
}) => {
  const { settings, categories, accounts } = useExpense();
  const otherAccounts = accounts.filter((a) => isUsableAccount(a) && a.id !== accountId);
  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name;
  const [filter, setFilter] = useState<Filter>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const isProblem = (r: CsvRow) => ['invalid_date', 'invalid_amount', 'needs_type', 'needs_account'].includes(r.status);
  const groups: Record<Filter, CsvRow[]> = {
    all: rows.filter((r) => r.status !== 'blank'),
    attention: rows.filter(isProblem),
    transfers: rows.filter((r) => r.transferHint !== null || r.transferWith !== null),
    duplicates: rows.filter((r) => r.status === 'duplicate'),
    ignored: rows.filter((r) => r.status === 'blank'),
  };
  const tabs: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'attention', label: 'Needs attention' },
    { id: 'transfers', label: 'Transfers' },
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
              className={`px-3 min-h-[36px] rounded-xl text-xs font-semibold whitespace-nowrap ${
                filter === t.id
                  ? 'bg-accent text-white'
                  : 'bg-muted text-fg-muted'
              }`}
            >
              {t.label} ({groups[t.id].length})
            </button>
          ))}
      </div>

      <div className="border border-line rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted text-fg-muted font-semibold">
            <tr>
              <th className="p-2.5">Import</th>
              <th className="p-2.5">Date</th>
              <th className="p-2.5">Description</th>
              <th className="p-2.5">Type</th>
              <th className="p-2.5">Category</th>
              <th className="p-2.5 text-right">Amount</th>
              <th className="p-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {visible.slice(0, limit).map((row) => {
              const isSkipped = !row.selected && !row.unresolved;
              const isTransfer = row.transferWith !== null;
              const categoryId = row.categoryId || (row.type ? defaultCategoryIds[row.type] : '');
              const canInclude = row.status !== 'invalid_amount' && row.status !== 'blank';
              return (
                <tr
                  key={row.index}
                  className={row.unresolved ? 'bg-expense-soft' : isSkipped ? 'opacity-60' : ''}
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
                        <span className="text-expense-text font-semibold">{row.rawDate || '(empty)'}</span>
                        <DateField
                          label={`Correct date for ${row.title}`}
                          value={row.date ?? ''}
                          onChange={(date) => onChange(row.index, { date })}
                          className="min-h-[36px] px-2 bg-surface border border-expense-line rounded-lg text-fg"
                        />
                      </span>
                    ) : (
                      row.date ?? row.rawDate
                    )}
                  </td>
                  <td className="p-2.5 min-w-[160px] max-w-[280px]">
                    <span className="block font-semibold text-fg truncate" title={row.title}>
                      {row.title}
                    </span>
                    {row.reference && <span className="block text-xs text-fg-subtle truncate">Ref: {row.reference}</span>}
                  </td>
                  <td className="p-2.5">
                    <select
                      aria-label={`Type for ${row.title}`}
                      value={isTransfer ? 'transfer' : row.type ?? ''}
                      disabled={row.status === 'blank' || row.status === 'invalid_amount'}
                      onChange={(e) =>
                        onChange(
                          row.index,
                          e.target.value === 'transfer'
                            ? { transferWith: row.transferHint?.otherAccountId ?? '' }
                            : { type: e.target.value as EntryType, transferWith: null }
                        )
                      }
                      className={`min-h-[36px] px-1.5 rounded-lg border bg-surface font-semibold ${
                        isTransfer
                          ? 'border-line text-transfer-text'
                          : row.type === null
                          ? 'border-warn text-warn-text'
                          : row.type === 'income'
                          ? 'border-line text-income-text'
                          : 'border-line text-expense-text'
                      }`}
                    >
                      <option value="" disabled>Choose</option>
                      <option value="expense">Expense</option>
                      <option value="income">Income</option>
                      {row.type !== null && otherAccounts.length > 0 && <option value="transfer">Transfer</option>}
                    </select>
                  </td>
                  <td className="p-2.5 min-w-[170px]">
                    {row.status === 'blank' || row.type === null ? (
                      <span className="text-fg-subtle">–</span>
                    ) : isTransfer ? (
                      <select
                        aria-label={`Other account for ${row.title}`}
                        value={row.transferWith ?? ''}
                        onChange={(e) => onChange(row.index, { transferWith: e.target.value })}
                        className={`w-full min-h-[36px] px-1.5 rounded-lg border bg-surface font-medium text-fg ${
                          row.transferWith ? 'border-line' : 'border-warn'
                        }`}
                      >
                        <option value="" disabled>{row.type === 'expense' ? 'To which account?' : 'From which account?'}</option>
                        {otherAccounts.map((a) => (
                          <option key={a.id} value={a.id}>{`${row.type === 'expense' ? 'To' : 'From'} ${a.name}`}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="flex items-center gap-1">
                        <select
                          aria-label={`Category for ${row.title}`}
                          value={categoryId}
                          onChange={(e) => onChange(row.index, { categoryId: e.target.value })}
                          className="flex-1 min-w-0 min-h-[36px] px-1.5 rounded-lg border border-line bg-surface font-medium text-fg"
                        >
                          {categories
                            .filter((c) => c.id === categoryId || c.type === 'both' || c.type === row.type)
                            .map((c) => (
                              <option key={c.id} value={c.id} style={optionDot(c.color)}>{c.name}</option>
                            ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => onAddRule(row, categoryId)}
                          aria-label={`Make a rule from ${row.title}`}
                          title="Always use a category for descriptions like this"
                          className="icon-btn"
                        >
                          <WandSparkles size={14} aria-hidden="true" />
                        </button>
                      </span>
                    )}
                    {!isTransfer && row.transferHint && row.status !== 'duplicate' && (
                      <button
                        type="button"
                        onClick={() => onChange(row.index, { transferWith: row.transferHint!.otherAccountId })}
                        className="mt-1 min-h-[32px] inline-flex items-center gap-1 font-semibold text-transfer-text hover:underline text-left"
                      >
                        <ArrowRightLeft size={12} aria-hidden="true" className="flex-shrink-0" />
                        {row.transferHint.matchId
                          ? `Matches ${accountName(row.transferHint.otherAccountId)}. Make it a transfer?`
                          : 'Looks like a transfer. Make it one?'}
                      </button>
                    )}
                  </td>
                  <td className="p-2.5 text-right font-semibold text-fg whitespace-nowrap">
                    {row.amount === null ? row.rawAmount || '(empty)' : formatCurrencyExact(row.amount, settings.currency)}
                  </td>
                  <td className={`p-2.5 font-semibold whitespace-nowrap ${STATUS[row.status].className}`}>
                    {row.isRecordedTransfer && row.status === 'duplicate' ? 'Transfer already added' : STATUS[row.status].label}
                    {isSkipped && row.status !== 'blank' && ' · skipped'}
                  </td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-fg-subtle">No rows here</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {visible.length > limit && (
        <button
          type="button"
          onClick={() => setLimit(limit + PAGE_SIZE)}
          className="mt-2 text-xs font-semibold text-accent-text hover:underline"
        >
          Show {Math.min(PAGE_SIZE, visible.length - limit)} more of {visible.length - limit}
        </button>
      )}
    </div>
  );
};
