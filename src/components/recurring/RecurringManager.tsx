import React, { useState, useMemo } from 'react';
import { 
  Repeat, 
  Plus, 
  Check, 
  Clock, 
  Calendar, 
  Edit3, 
  Trash2, 
  Zap
} from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { RecurringTransaction } from '../../types';
import { formatCurrency, formatDateDisplay } from '../../utils/formatters';
import { CategoryIcon } from '../common/CategoryIcon';
import { EmptyState } from '../common/EmptyState';
import { RecurringModal } from '../modals/RecurringModal';
import { differenceInDays, parseISO, format } from 'date-fns';

export const RecurringManager: React.FC = () => {
  const { 
    recurring, 
    categories, 
    accounts,
    settings, 
    updateRecurring, 
    deleteRecurring, 
    processDueRecurring 
  } = useExpense();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [recurringToEdit, setRecurringToEdit] = useState<RecurringTransaction | null>(null);
  const [processMessage, setProcessMessage] = useState<string | null>(null);

  const categoryMap = useMemo(() => {
    return new Map(categories.map((c) => [c.id, c]));
  }, [categories]);

  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  // Compute monthly normalized amounts
  const monthlyRecurringExpense = useMemo(() => {
    return recurring
      .filter((r) => r.active && r.type === 'expense')
      .reduce((sum, r) => {
        if (r.frequency === 'daily') return sum + r.amount * 30;
        if (r.frequency === 'weekly') return sum + r.amount * 4.33;
        if (r.frequency === 'yearly') return sum + r.amount / 12;
        return sum + r.amount;
      }, 0);
  }, [recurring]);

  const monthlyRecurringIncome = useMemo(() => {
    return recurring
      .filter((r) => r.active && r.type === 'income')
      .reduce((sum, r) => {
        if (r.frequency === 'daily') return sum + r.amount * 30;
        if (r.frequency === 'weekly') return sum + r.amount * 4.33;
        if (r.frequency === 'yearly') return sum + r.amount / 12;
        return sum + r.amount;
      }, 0);
  }, [recurring]);

  // Items due now or in the past
  const dueItems = recurring.filter((r) => r.active && r.nextDueDate <= todayStr);

  const handleProcessDue = () => {
    const count = processDueRecurring();
    if (count > 0) {
      setProcessMessage(`Successfully logged ${count} due payment(s) to your transactions!`);
      setTimeout(() => setProcessMessage(null), 4000);
    } else {
      setProcessMessage('No payments are currently due.');
      setTimeout(() => setProcessMessage(null), 3000);
    }
  };

  const handleToggleActive = (id: string, currentStatus: boolean) => {
    updateRecurring(id, { active: !currentStatus });
  };

  const handleDelete = (id: string, title: string) => {
    if (confirm(`Delete recurring item "${title}"?`)) {
      deleteRecurring(id);
    }
  };

  const handleEdit = (item: RecurringTransaction) => {
    setRecurringToEdit(item);
    setIsModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-fg">Subscriptions & Recurring Bills</h2>
          <p className="text-xs text-fg-muted">
            Track fixed commitments, software subscriptions, rent, and scheduled income
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {dueItems.length > 0 && (
            <button
              onClick={handleProcessDue}
              className="btn bg-warn hover:bg-warn-hover text-white"
            >
              <Zap size={16} />
              <span>Process Due Bills ({dueItems.length})</span>
            </button>
          )}

          <button
            onClick={() => {
              setRecurringToEdit(null);
              setIsModalOpen(true);
            }}
            className="btn btn-primary"
          >
            <Plus size={16} />
            <span>Add Subscription</span>
          </button>
        </div>
      </div>

      {/* Toast Feedback */}
      {processMessage && (
        <div className="p-3 bg-income-soft border border-income-line text-income-text rounded-xl text-xs font-semibold flex items-center gap-2 animate-fade-in">
          <Check size={16} className="text-income-text" />
          <span>{processMessage}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-tile-peach p-5 rounded-3xl">
          <span className="block text-sm font-semibold text-fg mb-3">
            Monthly Fixed Expenses
          </span>
          <div className="text-2xl font-bold tracking-tight text-expense-text">
            {formatCurrency(monthlyRecurringExpense, settings.currency, settings.showDecimals)}
          </div>
          <div className="mt-2 text-xs text-fg-muted font-medium">
            Projected monthly subscription burn
          </div>
        </div>

        <div className="bg-tile-mint p-5 rounded-3xl">
          <span className="block text-sm font-semibold text-fg mb-3">
            Monthly Recurring Income
          </span>
          <div className="text-2xl font-bold tracking-tight text-income-text">
            {formatCurrency(monthlyRecurringIncome, settings.currency, settings.showDecimals)}
          </div>
          <div className="mt-2 text-xs text-fg-muted font-medium">
            Expected salary & recurring cash inflow
          </div>
        </div>

        <div className="bg-tile-butter p-5 rounded-3xl">
          <span className="block text-sm font-semibold text-fg mb-3">
            Due & Upcoming
          </span>
          <div className="text-2xl font-bold tracking-tight text-fg flex items-center gap-2">
            <span>{dueItems.length} Due</span>
          </div>
          <div className="mt-2 text-xs text-fg-muted font-medium">
            {recurring.filter((r) => r.active).length} total active recurring entries
          </div>
        </div>
      </div>

      {/* Due Now Alert Banner */}
      {dueItems.length > 0 && (
        <div className="p-4 bg-warn-soft border border-warn-line rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-warn-soft text-warn-text rounded-xl">
              <Clock size={20} />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-warn-text">
                You have {dueItems.length} recurring item(s) due!
              </h4>
              <p className="text-xs text-warn-text">
                Clicking "Process Due Bills" logs them into your transactions list and updates next due dates.
              </p>
            </div>
          </div>
          <button
            onClick={handleProcessDue}
            className="btn bg-warn hover:bg-warn-hover text-white self-start sm:self-auto"
          >
            Process Now
          </button>
        </div>
      )}

      {/* Recurring Cards List */}
      {recurring.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Repeat}
            title="No subscriptions or recurring bills"
            description="Keep track of monthly subscriptions like Netflix, Spotify, gym memberships, and rent payments."
          >
            <button
              onClick={() => {
                setRecurringToEdit(null);
                setIsModalOpen(true);
              }}
              className="btn btn-primary"
            >
              Add First Subscription
            </button>
          </EmptyState>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recurring.map((item) => {
            const cat = categoryMap.get(item.categoryId);
            const isExpense = item.type === 'expense';
            const diffDays = differenceInDays(parseISO(item.nextDueDate), new Date());

            let dueBadge = (
              <span className="text-xs text-fg-muted font-medium">
                Due in {diffDays} day{diffDays !== 1 ? 's' : ''} ({formatDateDisplay(item.nextDueDate)})
              </span>
            );

            if (diffDays < 0) {
              dueBadge = (
                <span className="text-xs text-expense-text font-semibold bg-expense-soft px-2 py-0.5 rounded-md">
                  Overdue by {Math.abs(diffDays)} day{Math.abs(diffDays) !== 1 ? 's' : ''}
                </span>
              );
            } else if (diffDays === 0) {
              dueBadge = (
                <span className="text-xs text-warn-text font-semibold bg-warn-soft px-2 py-0.5 rounded-md">
                  Due Today!
                </span>
              );
            }

            return (
              <div
                key={item.id}
                className={`card p-5 ${item.active ? '' : '!bg-muted'}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0"
                      style={{
                        backgroundColor: `${cat?.color || '#6366f1'}20`,
                        color: cat?.color || '#4f46e5',
                      }}
                    >
                      <CategoryIcon name={cat?.icon || 'Tag'} size={20} />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-fg">{item.title}</h4>
                      <div className="flex items-center gap-2 text-xs text-fg-muted mt-0.5">
                        <span className="capitalize">{item.frequency}</span>
                        <span>•</span>
                        <span>{cat?.name || 'Category'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div
                      className={`text-base font-semibold ${
                        isExpense ? 'text-fg': 'text-income-text'
                      }`}
                    >
                      {isExpense ? '-' : '+'}
                      {formatCurrency(item.amount, settings.currency, settings.showDecimals)}
                    </div>
                    <span className="text-xs font-medium text-fg-subtle">
                      {accountNames.get(item.accountId)}
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar size={14} className="text-fg-subtle" />
                    {dueBadge}
                  </div>

                  <div className="flex items-center gap-2 ml-auto">
                    {/* Active toggle */}
                    <button
                      onClick={() => handleToggleActive(item.id, item.active)}
                      className={`text-xs px-3 min-h-[36px] rounded-lg font-semibold transition-colors ${
                        item.active
                          ? 'bg-income-soft text-income-text hover:bg-income-soft'
                          : 'bg-muted text-fg-muted hover:bg-strong'
                      }`}
                    >
                      {item.active ? 'Active' : 'Paused'}
                    </button>

                    <button
                      onClick={() => handleEdit(item)}
                      className="icon-btn hover:text-accent-text"
                      title="Edit"
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      onClick={() => handleDelete(item.id, item.title)}
                      className="icon-btn hover:text-expense-text"
                      title="Delete"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal */}
      <RecurringModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        recurringToEdit={recurringToEdit}
      />
    </div>
  );
};

