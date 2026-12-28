import React, { useMemo, useState } from 'react';
import { 
  PiggyBank, 
  Plus, 
  AlertCircle, 
  ChevronLeft,
  ChevronRight,
  Edit3, 
  Trash2
} from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { Budget } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { daysLeftInMonth, monthBudget, monthSpending, safeToSpend } from '../../utils/budgets';
import { CategoryIcon } from '../common/CategoryIcon';
import { EmptyState } from '../common/EmptyState';
import { ProgressBar } from '../common/ProgressBar';
import { useConfirm } from '../common/useConfirm';
import { addMonths, format, parseISO } from 'date-fns';
import { BudgetModal } from '../modals/BudgetModal';

export const BudgetManager: React.FC = () => {
  const { budgets, overallBudget, categories, transactions, settings, deleteBudget } = useExpense();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [budgetToEdit, setBudgetToEdit] = useState<Budget | null>(null);

  const categoryMap = useMemo(() => {
    return new Map(categories.map((c) => [c.id, c]));
  }, [categories]);

  // Spending in the month being viewed. The limits are the ones in use now.
  const today = format(new Date(), 'yyyy-MM-dd');
  const currentMonthKey = today.slice(0, 7);
  const [viewedMonth, setViewedMonth] = useState<string | null>(null); // null follows the current month
  const monthKey = viewedMonth ?? currentMonthKey;
  const isCurrentMonth = monthKey === currentMonthKey;
  const monthName = format(parseISO(`${monthKey}-01`), 'MMMM yyyy');
  const stepMonth = (step: number) => {
    const next = format(addMonths(parseISO(`${monthKey}-01`), step), 'yyyy-MM');
    setViewedMonth(next === currentMonthKey ? null : next);
  };

  const spending = useMemo(() => monthSpending(transactions, monthKey), [transactions, monthKey]);
  const overview = monthBudget(budgets, overallBudget, spending);
  const totalBudgeted = budgets.reduce((sum, b) => sum + b.monthlyLimit, 0);
  const money = (n: number, decimals = settings.showDecimals) => formatCurrency(n, settings.currency, decimals);

  const budgetStats = useMemo(() => {
    return budgets.map((b) => {
      const category = categoryMap.get(b.categoryId);
      const spent = spending.byCategory.get(b.categoryId) ?? 0;
      const limit = b.monthlyLimit;
      const percentage = Math.round((spent / limit) * 100);
      const remaining = limit - spent;
      const isOver = spent >= limit;
      const isWarning = spent >= (limit * b.alertThresholdPercentage) / 100 && !isOver;

      return {
        ...b,
        category,
        spent,
        percentage,
        remaining,
        isOver,
        isWarning,
      };
    });
  }, [budgets, spending, categoryMap]);

  const capUsed = overallBudget ? Math.round((spending.total / overallBudget.monthlyLimit) * 100) : 0;
  const overCount = budgetStats.filter((b) => b.isOver).length + (capUsed >= 100 ? 1 : 0);
  const [isCapOpen, setIsCapOpen] = useState(false);
  const { ask, dialog } = useConfirm();

  const handleEdit = (budget: Budget) => {
    setBudgetToEdit(budget);
    setIsModalOpen(true);
  };

  const handleDelete = (id: string, categoryName: string) => {
    ask({
      title: 'Remove budget?',
      message: `Remove the budget limit for ${categoryName}? Your transactions are not affected.`,
      confirmLabel: 'Remove',
      onConfirm: () => deleteBudget(id),
    });
  };

  return (
    <div className="space-y-6">
      {dialog}
      {/* Top Header & Overview Cards */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-fg">Monthly Budget Limits</h2>
          <p className="text-xs text-fg-muted">
            Set spending targets per category to stay in control of your finances
          </p>
        </div>
        <button
          onClick={() => {
            setBudgetToEdit(null);
            setIsModalOpen(true);
          }}
          className="btn btn-primary self-start sm:self-auto"
        >
          <Plus size={16} strokeWidth={2.5} />
          <span>Set New Budget</span>
        </button>
      </div>

      {/* Month selector */}
      <div role="group" aria-label="Month" className="flex items-center justify-between sm:justify-start gap-1">
        <button onClick={() => stepMonth(-1)} aria-label="Previous month" className="icon-btn bg-surface border border-line">
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <span aria-live="polite" className="min-w-[9.5rem] text-center text-sm font-semibold text-fg">{monthName}</span>
        <button
          onClick={() => stepMonth(1)}
          disabled={isCurrentMonth}
          aria-label="Next month"
          className="icon-btn bg-surface border border-line disabled:opacity-40"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <button
          onClick={() => setViewedMonth(null)}
          className={`min-h-[36px] px-3 text-xs font-semibold text-accent-text hover:underline ${isCurrentMonth ? 'invisible' : ''}`}
        >
          This month
        </button>
      </div>

      {/* Summary */}
      <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${isCurrentMonth ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        {isCurrentMonth && (
          <div className="bg-tile-mint p-4 sm:p-5 rounded-3xl">
            <span className="block text-sm font-semibold text-fg mb-2 sm:mb-3">Safe to spend today</span>
            <div className="text-xl sm:text-2xl font-bold tracking-tight text-fg break-words">
              {overview ? money(safeToSpend(overview.remaining, today)) : '—'}
            </div>
            <div className="mt-2 text-xs text-fg-muted font-medium">
              {overview
                ? `For each of the ${daysLeftInMonth(today)} day${daysLeftInMonth(today) === 1 ? '' : 's'} left`
                : 'Set a budget or a cap first'}
            </div>
          </div>
        )}
        <div className="bg-tile-sky p-4 sm:p-5 rounded-3xl">
          <span className="block text-sm font-semibold text-fg mb-2 sm:mb-3">Category budgets</span>
          <div className="text-xl sm:text-2xl font-bold tracking-tight text-fg break-words">{money(totalBudgeted)}</div>
          <div className="mt-2 text-xs text-fg-muted font-medium">
            Across {budgets.length} categor{budgets.length === 1 ? 'y' : 'ies'}
          </div>
        </div>
        <div className="bg-tile-peach p-4 sm:p-5 rounded-3xl">
          <span className="block text-sm font-semibold text-fg mb-2 sm:mb-3">All spending</span>
          <div className="text-xl sm:text-2xl font-bold tracking-tight text-fg break-words">{money(spending.total)}</div>
          <div className="mt-2 text-xs text-fg-muted font-medium">In {monthName}</div>
        </div>
        <div className={`bg-tile-butter p-4 sm:p-5 rounded-3xl ${isCurrentMonth ? '' : 'col-span-2 lg:col-span-1'}`}>
          <span className="block text-sm font-semibold text-fg mb-2 sm:mb-3">Budget health</span>
          <div className={`text-xl sm:text-2xl font-bold tracking-tight ${overCount > 0 ? 'text-expense-text' : 'text-income-text'}`}>
            {overCount > 0 ? `${overCount} exceeded` : 'On track'}
          </div>
          <div className="mt-2 text-xs text-fg-muted font-medium">
            {overview
              ? `${money(Math.abs(overview.remaining), false)} ${overview.remaining >= 0 ? 'left' : 'over'}${overview.isCap ? ' of your cap' : ''}`
              : 'No limits set'}
          </div>
        </div>
      </div>

      {/* Overall cap */}
      <section aria-labelledby="cap-title" className="card p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 id="cap-title" className="text-sm font-semibold text-fg">Overall monthly cap</h3>
            <p className="text-xs text-fg-muted">
              {overallBudget
                ? `${money(spending.total)} of ${money(overallBudget.monthlyLimit, false)} spent in all categories`
                : 'One limit for everything you spend, on top of category budgets'}
            </p>
          </div>
          <button onClick={() => setIsCapOpen(true)} className="btn btn-secondary flex-shrink-0">
            {overallBudget ? 'Edit cap' : 'Set cap'}
          </button>
        </div>
        {overallBudget && (
          <>
            <ProgressBar
              percentage={capUsed}
              label="Overall monthly cap used"
              tone={capUsed >= 100 ? 'expense' : capUsed >= overallBudget.alertThresholdPercentage ? 'warn' : 'income'}
            />
            <div className="flex justify-between text-xs text-fg-muted font-medium">
              <span>{capUsed}% used</span>
              <span className={spending.total > overallBudget.monthlyLimit ? 'text-expense-text font-semibold' : ''}>
                {money(Math.abs(overallBudget.monthlyLimit - spending.total), false)}{' '}
                {spending.total > overallBudget.monthlyLimit ? 'over' : 'left'}
              </span>
            </div>
          </>
        )}
      </section>

      {/* Budgets Grid */}
      {budgetStats.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={PiggyBank}
            title="No category budgets created yet"
            description="Establish category limits (like Groceries, Dining, Entertainment) to prevent overspending."
          >
            <button
              onClick={() => {
                setBudgetToEdit(null);
                setIsModalOpen(true);
              }}
              className="btn btn-primary"
            >
              Create Your First Budget
            </button>
          </EmptyState>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {budgetStats.map((item) => {
            const cat = item.category;
            let statusBadge = (
              <span className="px-2.5 py-1 bg-income-soft text-income-text text-xs font-semibold rounded-lg">
                Remaining: {formatCurrency(item.remaining, settings.currency, false)}
              </span>
            );

            if (item.isOver) {
              statusBadge = (
                <span className="px-2.5 py-1 bg-expense-soft text-expense-text text-xs font-semibold rounded-lg flex items-center gap-1">
                  <AlertCircle size={12} />
                  Over by {formatCurrency(Math.abs(item.remaining), settings.currency, false)}
                </span>
              );
            } else if (item.isWarning) {
              statusBadge = (
                <span className="px-2.5 py-1 bg-warn-soft text-warn-text text-xs font-semibold rounded-lg">
                  Near Limit ({item.percentage}%)
                </span>
              );
            }

            return (
              <div
                key={item.id}
                className="card p-5 transition-colors space-y-4"
              >
                {/* Header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center"
                      style={{
                        backgroundColor: `${cat?.color || '#6366f1'}20`,
                        color: cat?.color || '#4f46e5',
                      }}
                    >
                      <CategoryIcon name={cat?.icon || 'Tag'} size={20} />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-fg">
                        {cat?.name || 'Category'}
                      </h4>
                      <p className="text-xs text-fg-subtle">
                        Monthly Cap: {formatCurrency(item.monthlyLimit, settings.currency, false)}
                      </p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleEdit(item)}
                      className="icon-btn hover:text-accent-text"
                      title="Edit Budget"
                      aria-label={`Edit budget for ${cat?.name || 'this category'}`}
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      onClick={() => handleDelete(item.id, cat?.name || 'this category')}
                      className="icon-btn hover:text-expense-text"
                      title="Delete Budget"
                      aria-label={`Delete budget for ${cat?.name || 'this category'}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {/* Numbers */}
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="text-xl font-semibold text-fg">
                      {formatCurrency(item.spent, settings.currency, settings.showDecimals)}
                    </span>
                    <span className="text-xs text-fg-subtle ml-1 font-medium">
                      spent of {formatCurrency(item.monthlyLimit, settings.currency, false)}
                    </span>
                  </div>
                  <div>{statusBadge}</div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1">
                  <ProgressBar
                    percentage={item.percentage}
                    label={`${cat?.name || 'Category'} budget used`}
                    tone={item.isOver ? 'expense' : item.isWarning ? 'warn' : 'income'}
                  />
                  <div className="flex justify-between text-xs text-fg-subtle font-medium">
                    <span>{item.percentage}% used</span>
                    <span>Alert threshold at {item.alertThresholdPercentage}%</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BudgetModal isOpen={isCapOpen} onClose={() => setIsCapOpen(false)} budgetToEdit={overallBudget} isOverallCap />

      {/* Budget Modal */}
      <BudgetModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        budgetToEdit={budgetToEdit}
      />
    </div>
  );
};

