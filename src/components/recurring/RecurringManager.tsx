import React, { useState, useMemo, useRef } from 'react';
import { 
  Repeat, 
  Plus, 
  Check, 
  Clock, 
  Calendar, 
  CalendarPlus,
  Edit3, 
  Trash2, 
  SkipForward,
  Zap
} from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { RecurringTransaction } from '../../types';
import { canLog, dueDates, monthlyAmount } from '../../utils/recurring';
import { buildBillsCalendar, calendarBills } from '../../utils/ics';
import { formatCurrency, formatCurrencyExact, formatDateDisplay } from '../../utils/formatters';
import { CategoryIcon } from '../common/CategoryIcon';
import { EmptyState } from '../common/EmptyState';
import { CatchUpDialog } from './CatchUpDialog';
import { RecurringModal } from '../modals/RecurringModal';
import { differenceInCalendarDays, parseISO, format } from 'date-fns';

export const RecurringManager: React.FC = () => {
  const { 
    recurring, 
    categories, 
    accounts,
    settings, 
    updateRecurring, 
    deleteRecurring, 
    logRecurring,
    skipRecurring
  } = useExpense();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [recurringToEdit, setRecurringToEdit] = useState<RecurringTransaction | null>(null);
  const [catchUp, setCatchUp] = useState<{ item: RecurringTransaction; dates: string[] }[] | null>(null);
  const [processMessage, setProcessMessage] = useState<string | null>(null);

  const messageTimer = useRef<number>();

  const categoryMap = useMemo(() => {
    return new Map(categories.map((c) => [c.id, c]));
  }, [categories]);

  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const monthlyTotal = (type: RecurringTransaction['type']) =>
    recurring.filter((r) => r.active && r.type === type).reduce((sum, r) => sum + monthlyAmount(r), 0);
  const monthlyRecurringExpense = monthlyTotal('expense');
  const monthlyRecurringIncome = monthlyTotal('income');
  const monthlyTransfers = monthlyTotal('transfer');

  // Items due now or in the past, with every due date they have reached
  const dueItems = recurring.map((item) => ({ item, dates: dueDates(item, todayStr) })).filter((d) => d.dates.length > 0);

  const announce = (message: string) => {
    setProcessMessage(message);
    clearTimeout(messageTimer.current);
    messageTimer.current = window.setTimeout(() => setProcessMessage(null), 5000);
  };

  const paidLabel = (item: RecurringTransaction) => (item.type === 'income' ? 'Mark Received' : 'Mark Paid');

  const log = (items: { item: RecurringTransaction }[], mode: 'one' | 'all') => {
    const count = logRecurring(items.map((i) => i.item.id), mode);
    setCatchUp(null);
    announce(
      count > 0
        ? `Logged ${count} transaction${count === 1 ? '' : 's'}${items.length === 1 ? ` for ${items[0].item.title}` : ''}.`
        : 'Nothing was logged. Check that each transfer has an account to go to.'
    );
  };

  const skip = (item: RecurringTransaction) => {
    skipRecurring(item.id);
    announce(`Skipped ${item.title} for ${formatDateDisplay(item.nextDueDate)}. Nothing was logged.`);
  };

  const exportCalendar = () => {
    const text = buildBillsCalendar(recurring, new Date(), (item) => ({
      summary: `${item.title} due: ${formatCurrencyExact(item.amount, settings.currency, settings.showDecimals)}`,
      description: [
        item.type === 'transfer'
          ? `Transfer from ${accountNames.get(item.accountId)} to ${accountNames.get(item.transferToAccountId ?? '') ?? 'another account'}`
          : `Paid from ${accountNames.get(item.accountId)}`,
        item.notes,
      ].filter(Boolean).join('\n'),
    }));
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `trackwise_bills_${todayStr}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    const count = calendarBills(recurring).length;
    announce(`Saved ${count} bill${count === 1 ? '' : 's'} to a calendar file. Open it to add the reminders to your calendar.`);
  };

  const handleProcessDue = () => {
    if (dueItems.some((d) => d.dates.length > 1)) setCatchUp(dueItems);
    else log(dueItems, 'one');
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

          {calendarBills(recurring).length > 0 && (
            <button
              onClick={exportCalendar}
              className="btn btn-secondary"
              title="Download a calendar file (.ics) with a reminder the day before each bill"
            >
              <CalendarPlus size={16} aria-hidden="true" />
              <span>Export to Calendar</span>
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
        <div role="status" className="p-3 bg-income-soft border border-income-line text-income-text rounded-xl text-xs font-semibold flex items-center gap-2 animate-fade-in">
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
            {monthlyTransfers > 0
              ? `Plus ${formatCurrency(monthlyTransfers, settings.currency, settings.showDecimals)} moved between your accounts`
              : 'Projected monthly subscription burn'}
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
            {recurring.filter((r) => r.active).length} active recurring items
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
                {dueItems.length} recurring item{dueItems.length === 1 ? ' is' : 's are'} due
              </h4>
              <p className="text-xs text-warn-text">
                Log them all at once, or use Mark Paid and Skip on each card.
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
            const isTransfer = item.type === 'transfer';
            const isExpense = item.type === 'expense';
            const dates = dueDates(item, todayStr);
            const color = isTransfer ? '#64748b' : cat?.color || '#6366f1';
            const diffDays = differenceInCalendarDays(parseISO(item.nextDueDate), new Date());

            let dueBadge = (
              <span className="text-xs text-fg-muted font-medium">
                Due in {diffDays} day{diffDays !== 1 ? 's' : ''} ({formatDateDisplay(item.nextDueDate)})
              </span>
            );

            if (!item.active) {
              dueBadge = <span className="text-xs text-fg-muted font-medium">Paused</span>;
            } else if (diffDays < 0) {
              dueBadge = (
                <span className="text-xs text-expense-text font-semibold bg-expense-soft px-2 py-0.5 rounded-md">
                  {dates.length > 1
                    ? `${dates.length} cycles overdue`
                    : `Overdue by ${Math.abs(diffDays)} day${Math.abs(diffDays) !== 1 ? 's' : ''}`}
                </span>
              );
            } else if (diffDays === 0) {
              dueBadge = (
                <span className="text-xs text-warn-text font-semibold bg-warn-soft px-2 py-0.5 rounded-md">
                  Due today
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
                        backgroundColor: `${color}20`,
                        color,
                      }}
                    >
                      <CategoryIcon name={isTransfer ? 'ArrowLeftRight' : cat?.icon || 'Tag'} size={20} />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-fg">{item.title}</h4>
                      <div className="flex items-center gap-2 text-xs text-fg-muted mt-0.5">
                        <span className="capitalize">{item.frequency}</span>
                        <span>•</span>
                        <span>{isTransfer ? 'Transfer' : cat?.name || 'Uncategorized'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right flex-shrink-0 whitespace-nowrap">
                    <div
                      className={`text-base font-semibold ${
                        isTransfer ? 'text-transfer-text' : isExpense ? 'text-fg' : 'text-income-text'
                      }`}
                    >
                      {isTransfer ? '' : isExpense ? '-' : '+'}
                      {formatCurrency(item.amount, settings.currency, settings.showDecimals)}
                    </div>
                    <span className="text-xs font-medium text-fg-subtle">
                      {accountNames.get(item.accountId)}
                      {isTransfer && ` → ${accountNames.get(item.transferToAccountId ?? '') ?? 'choose account'}`}
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar size={14} className="text-fg-subtle" />
                    {dueBadge}
                  </div>

                  <div className="flex items-center gap-1 ml-auto">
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

                {item.active && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      onClick={() => (dates.length > 1 ? setCatchUp([{ item, dates }]) : log([{ item }], 'one'))}
                      disabled={!canLog(item)}
                      aria-label={`${paidLabel(item)}: ${item.title}`}
                      className={`btn px-2 sm:px-4 ${dates.length > 0 ? 'btn-primary' : 'btn-secondary'}`}
                    >
                      <Check size={15} aria-hidden="true" className="max-[359px]:hidden" />
                      {paidLabel(item)}
                    </button>
                    <button
                      onClick={() => skip(item)}
                      aria-label={`Skip this cycle: ${item.title}`}
                      className="btn btn-secondary px-2 sm:px-4"
                    >
                      <SkipForward size={15} aria-hidden="true" className="max-[359px]:hidden" />
                      Skip this cycle
                    </button>
                    {!canLog(item) && (
                      <p className="col-span-2 text-xs font-medium text-warn-text">
                        Edit this transfer and choose which account the money goes to.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {catchUp && <CatchUpDialog items={catchUp} onClose={() => setCatchUp(null)} onChoose={(mode) => log(catchUp, mode)} />}

      {/* Modal */}
      <RecurringModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        recurringToEdit={recurringToEdit}
      />
    </div>
  );
};

