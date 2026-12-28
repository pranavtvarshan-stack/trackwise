import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { Category } from '../../types';
import { formatCurrencyExact, roundMoney } from '../../utils/formatters';
import { FIELD_CLASS } from '../common/formStyles';
import { optionDot } from '../common/optionDot';

/** Rows as typed. They become numbers when the form is saved. */
export interface SplitRow {
  categoryId: string;
  amount: string;
}
export interface OwedRow {
  id: string;
  person: string;
  amount: string;
}

const MAX_ROWS = 20;
export const rowTotal = (rows: { amount: string }[]): number =>
  roundMoney(rows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0));

const RemoveButton: React.FC<{ label: string; onClick: () => void; disabled?: boolean }> = ({ label, onClick, disabled }) => (
  <button type="button" onClick={onClick} disabled={disabled} aria-label={label} className="icon-btn flex-shrink-0 hover:text-expense-text disabled:opacity-40">
    <Trash2 size={15} aria-hidden="true" />
  </button>
);

const AddButton: React.FC<{ onClick: () => void; disabled: boolean; children: string }> = ({ onClick, disabled, children }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="min-h-[36px] flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline disabled:opacity-40">
    <Plus size={14} aria-hidden="true" />
    {children}
  </button>
);

interface SplitFieldsProps {
  rows: SplitRow[];
  total: number;
  categories: Category[];
  onChange: (rows: SplitRow[]) => void;
}

/** One category and amount per row. Together they must equal the transaction's amount. */
export const SplitFields: React.FC<SplitFieldsProps> = ({ rows, total, categories, onChange }) => {
  const { settings } = useExpense();
  const left = roundMoney(total - rowTotal(rows));
  const money = (n: number) => formatCurrencyExact(n, settings.currency, true);
  const update = (index: number, changes: Partial<SplitRow>) =>
    onChange(rows.map((r, i) => (i === index ? { ...r, ...changes } : r)));

  return (
    <div className="space-y-2">
      {rows.map((row, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <select
            value={row.categoryId}
            onChange={(e) => update(i, { categoryId: e.target.value })}
            aria-label={`Category of part ${i + 1}`}
            className={`${FIELD_CLASS} flex-1 min-w-0`}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id} style={optionDot(c.color)}>{c.name}</option>
            ))}
          </select>
          <input
            type="number"
            step="any"
            value={row.amount}
            onChange={(e) => update(i, { amount: e.target.value })}
            placeholder="0.00"
            aria-label={`Amount of part ${i + 1}`}
            className={`${FIELD_CLASS} !w-28 flex-shrink-0`}
          />
          <RemoveButton label={`Remove part ${i + 1}`} disabled={rows.length <= 2} onClick={() => onChange(rows.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <AddButton
          disabled={rows.length >= MAX_ROWS}
          onClick={() => onChange([...rows, { categoryId: categories[0]?.id ?? '', amount: left > 0 ? String(left) : '' }])}
        >
          Add category
        </AddButton>
        <p role="status" className={`text-xs font-semibold ${left === 0 ? 'text-income-text' : 'text-warn-text'}`}>
          {left === 0 ? 'Adds up to the full amount' : left > 0 ? `${money(left)} left to assign` : `${money(-left)} too much`}
        </p>
      </div>
    </div>
  );
};

interface OwedFieldsProps {
  rows: OwedRow[];
  total: number;
  /** What each person has already paid back, by row ID. */
  paid: ReadonlyMap<string, number>;
  newId: () => string;
  onChange: (rows: OwedRow[]) => void;
}

/** Who owes how much of this expense. */
export const OwedFields: React.FC<OwedFieldsProps> = ({ rows, total, paid, newId, onChange }) => {
  const { settings } = useExpense();
  const share = roundMoney(total - rowTotal(rows));
  const update = (id: string, changes: Partial<OwedRow>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...changes } : r)));

  return (
    <div className="space-y-2">
      {rows.map((row, i) => (
        <div key={row.id}>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              maxLength={60}
              value={row.person}
              onChange={(e) => update(row.id, { person: e.target.value })}
              placeholder="Name"
              aria-label={`Person ${i + 1}`}
              className={`${FIELD_CLASS} flex-1 min-w-0`}
            />
            <input
              type="number"
              step="any"
              value={row.amount}
              onChange={(e) => update(row.id, { amount: e.target.value })}
              placeholder="0.00"
              aria-label={`Amount person ${i + 1} owes`}
              className={`${FIELD_CLASS} !w-28 flex-shrink-0`}
            />
            <RemoveButton label={`Remove person ${i + 1}`} onClick={() => onChange(rows.filter((r) => r.id !== row.id))} />
          </div>
          {paid.has(row.id) && (
            <p className="mt-1 text-xs text-fg-muted">
              {formatCurrencyExact(paid.get(row.id)!, settings.currency, true)} paid back already.
            </p>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <AddButton disabled={rows.length >= MAX_ROWS} onClick={() => onChange([...rows, { id: newId(), person: '', amount: '' }])}>
          Add person
        </AddButton>
        <p role="status" className={`text-xs font-semibold ${share < 0 ? 'text-warn-text' : 'text-fg-muted'}`}>
          {share < 0 ? 'More than the full amount' : `Your share: ${formatCurrencyExact(share, settings.currency, true)}`}
        </p>
      </div>
    </div>
  );
};
