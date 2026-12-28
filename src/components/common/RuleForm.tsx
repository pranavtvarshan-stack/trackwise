import React, { useState } from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { compilePattern } from '../../utils/categoryRules';
import { FIELD_CLASS, LABEL_CLASS } from './formStyles';
import { optionDot } from './optionDot';

interface RuleFormProps {
  idPrefix: string;
  initialPattern?: string;
  initialCategoryId?: string;
  submitLabel: string;
  onSubmit: (pattern: string, categoryId: string) => void;
  onCancel?: () => void;
}

/** "Description contains … → category …". Not a <form>, so it also works inside one. */
export const RuleForm: React.FC<RuleFormProps> = ({
  idPrefix,
  initialPattern = '',
  initialCategoryId = '',
  submitLabel,
  onSubmit,
  onCancel,
}) => {
  const { categories } = useExpense();
  const [pattern, setPattern] = useState(initialPattern);
  const [categoryId, setCategoryId] = useState(initialCategoryId);

  const isUsable = compilePattern(pattern) !== null;
  const canSubmit = isUsable && categories.some((c) => c.id === categoryId);
  const submit = () => {
    if (!canSubmit) return;
    onSubmit(pattern.trim(), categoryId);
    setPattern('');
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${idPrefix}-pattern`} className={LABEL_CLASS}>Description contains</label>
          <input
            id={`${idPrefix}-pattern`}
            type="text"
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              submit();
            }}
            placeholder="e.g. SWIGGY|ZOMATO"
            autoComplete="off"
            autoCapitalize="characters"
            aria-describedby={`${idPrefix}-help`}
            className={FIELD_CLASS}
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-category`} className={LABEL_CLASS}>Use category</label>
          <select
            id={`${idPrefix}-category`}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={`${FIELD_CLASS} cursor-pointer`}
          >
            <option value="" disabled>Choose a category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id} style={optionDot(c.color)}>{c.name}</option>
            ))}
          </select>
        </div>
      </div>
      <p id={`${idPrefix}-help`} className={`text-xs ${pattern.trim() && !isUsable ? 'text-expense-text font-medium' : 'text-fg-muted'}`}>
        {pattern.trim() && !isUsable
          ? 'This pattern would match everything or is too complex. Try plain words separated by |.'
          : 'Separate several words with |. Capital letters do not matter. Regular expressions also work.'}
      </p>
      <div className="flex gap-2">
        <button type="button" onClick={submit} disabled={!canSubmit} className="btn btn-primary">
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn text-fg-muted hover:text-fg hover:bg-muted">
            Cancel
          </button>
        )}
      </div>
    </div>
  );
};
