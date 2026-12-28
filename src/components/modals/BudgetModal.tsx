import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { optionDot } from '../common/optionDot';
import { useEscape } from '../common/useEscape';
import { Budget } from '../../types';

interface BudgetModalProps {
  isOpen: boolean;
  onClose: () => void;
  budgetToEdit?: Budget | null;
  /** Edits the cap on all spending instead of one category. */
  isOverallCap?: boolean;
}

export const BudgetModal: React.FC<BudgetModalProps> = ({
  isOpen,
  onClose,
  budgetToEdit,
  isOverallCap = false,
}) => {
  const { categories, budgets, addBudget, updateBudget, setOverallBudget, settings } = useExpense();

  const [categoryId, setCategoryId] = useState('');
  const [monthlyLimit, setMonthlyLimit] = useState('');
  const [alertThreshold, setAlertThreshold] = useState('80');
  const [error, setError] = useState('');
  useEscape(onClose, isOpen);

  // Only expense categories, and filter out those that already have a budget (unless editing)
  const expenseCategories = categories.filter((c) => c.type === 'expense' || c.type === 'both');
  const usedCategoryIds = new Set(
    budgets
      .filter((b) => !budgetToEdit || b.id !== budgetToEdit.id)
      .map((b) => b.categoryId)
  );
  const availableCategories = expenseCategories.filter((c) => !usedCategoryIds.has(c.id));

  useEffect(() => {
    setError('');
    if (budgetToEdit) {
      setCategoryId(budgetToEdit.categoryId);
      setMonthlyLimit(budgetToEdit.monthlyLimit.toString());
      setAlertThreshold(budgetToEdit.alertThresholdPercentage.toString());
    } else {
      if (availableCategories.length > 0) {
        setCategoryId(availableCategories[0].id);
      } else {
        setCategoryId('');
      }
      setMonthlyLimit('');
      setAlertThreshold('80');
      setError('');
    }
  }, [budgetToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const limit = parseFloat(monthlyLimit);
    const threshold = parseInt(alertThreshold, 10);

    if (!isOverallCap && !categoryId) {
      setError('Please select a category for this budget.');
      return;
    }
    if (isNaN(limit) || limit <= 0) {
      setError('Monthly limit must be greater than 0.');
      return;
    }
    if (isNaN(threshold) || threshold < 10 || threshold > 100) {
      setError('Alert threshold must be between 10% and 100%.');
      return;
    }

    if (isOverallCap) {
      setOverallBudget({ monthlyLimit: limit, alertThresholdPercentage: threshold });
    } else if (budgetToEdit) {
      updateBudget(budgetToEdit.id, {
        categoryId,
        monthlyLimit: limit,
        alertThresholdPercentage: threshold,
      });
    } else {
      addBudget({
        categoryId,
        monthlyLimit: limit,
        alertThresholdPercentage: threshold,
      });
    }

    onClose();
  };

  return (
    <div className="!m-0 fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 animate-scrim">
      <div role="dialog" aria-modal="true" aria-labelledby="budgetModal-title" className="animate-sheet bg-surface rounded-t-3xl sm:rounded-2xl shadow-overlay max-w-md w-full overflow-hidden border border-line pb-safe sm:pb-0">
        <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-line">
          <h2 id="budgetModal-title" className="text-lg sm:text-xl font-semibold text-fg">
            {isOverallCap ? 'Overall Monthly Cap' : budgetToEdit ? 'Edit Budget' : 'Set Category Budget'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="icon-btn"
          >
            <X size={19} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
          {error && (
            <div className="p-3 text-sm text-expense-text bg-expense-soft border border-expense-line rounded-xl">
              {error}
            </div>
          )}

          {isOverallCap ? (
            <p className="text-sm text-fg-muted">
              The most you want to spend in a month across every category, including those without a budget.
            </p>
          ) : (
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              Category *
            </label>
            {availableCategories.length === 0 && !budgetToEdit ? (
              <p className="text-sm text-warn-text bg-warn-soft p-3 rounded-xl border border-warn-line">
                All existing expense categories already have a budget set!
              </p>
            ) : (
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                disabled={Boolean(budgetToEdit)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
              >
                {budgetToEdit ? (
                  <option value={budgetToEdit.categoryId}>
                    {categories.find((c) => c.id === budgetToEdit.categoryId)?.name}
                  </option>
                ) : (
                  availableCategories.map((c) => (
                    <option key={c.id} value={c.id} style={optionDot(c.color)}>
                      {c.name}
                    </option>
                  ))
                )}
              </select>
            )}
          </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              {isOverallCap ? 'Monthly Cap' : 'Monthly Budget Limit'} ({settings.currency.symbol}) *
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-subtle font-semibold">
                {settings.currency.symbol}
              </span>
              <input
                type="number"
                step="any"
                placeholder="500.00"
                value={monthlyLimit}
                onChange={(e) => {
                  setMonthlyLimit(e.target.value);
                  setError('');
                }}
                className={`w-full min-h-[44px] ${settings.currency.symbol.length > 1 ? 'pl-14' : 'pl-9'} pr-4 py-2 bg-surface border border-line-strong rounded-xl text-fg text-lg font-semibold outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle`}
                required
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-fg-muted">
                Alert Threshold: {alertThreshold}%
              </label>
              <span className="text-xs text-fg-subtle">Notifies when spending reaches this level</span>
            </div>
            <input
              type="range"
              min="50"
              max="100"
              step="5"
              value={alertThreshold}
              onChange={(e) => setAlertThreshold(e.target.value)}
              className="w-full h-2 bg-strong rounded-lg appearance-none cursor-pointer accent-accent"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-line">
            {isOverallCap && budgetToEdit && (
              <button
                type="button"
                onClick={() => {
                  setOverallBudget(null);
                  onClose();
                }}
                className="btn text-expense-text hover:bg-expense-soft mr-auto"
              >
                Remove
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="btn text-fg-muted hover:text-fg hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isOverallCap && availableCategories.length === 0 && !budgetToEdit}
              className="btn btn-primary"
            >
              {isOverallCap ? 'Save Cap' : budgetToEdit ? 'Save Budget' : 'Set Budget'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

