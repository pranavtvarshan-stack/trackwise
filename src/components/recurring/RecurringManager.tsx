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
  Pause,
  Play,
  SkipForward,
  Zap
} from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { RecurringTransaction } from '../../types';
import {
  canLog, currentSkip, dueDates, isFinished, isLive, isRestarting, logCycles, monthlyAmount, remainingPayments, resumeChanges, skipChanges, undoSkipChanges,
} from '../../utils/recurring';
import { useConfirm } from '../common/useConfirm';
import { buildBillsCalendar, calendarBills } from '../../utils/ics';
import { formatCurrency, formatCurrencyExact, formatDate, formatDateDisplay } from '../../utils/formatters';
import { CategoryIcon } from '../common/CategoryIcon';
import { EmptyState } from '../common/EmptyState';
import { BillAlerts } from '../common/BillAlerts';
import { FundsGate } from '../common/FundsGate';
import { CardBillAlerts } from '../common/CardBillAlerts';
import { TransactionDraft } from '../../utils/duplicate';
import { CalendarCard } from './CalendarCard';
import { SkipDialog } from './SkipDialog';
import { CatchUpDialog } from './CatchUpDialog';
import { RecurringModal } from '../modals/RecurringModal';
import { differenceInCalendarDays, parseISO, format } from 'date-fns';

interface RecurringManagerProps {
  /** Opens the form for a new transaction with these values filled in. */
  onOpenDraft: (draft: TransactionDraft) => void;
  onSync: () => void;
}

export const RecurringManager: React.FC<RecurringManagerProps> = ({ onOpenDraft, onSync }) => {
  const { 
    recurring, 
    categories, 
    accounts,
    settings, 
    updateRecurring, 
    deleteRecurring, 
    logRecurring
  } = useExpense();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [recurringToEdit, setRecurringToEdit] = useState<RecurringTransaction | null>(null);
  const [catchUp, setCatchUp] = useState<{ item: RecurringTransaction; dates: string[] }[] | null>(null);
  const [skipping, setSkipping] = useState<RecurringTransaction | null>(null);
  /** Checked against the balances before anything is logged. */
  const [logging, setLogging] = useState<{ items: { item: RecurringTransaction }[]; mode: 'one' | 'all' } | null>(null);
  const [processMessage, setProcessMessage] = useState<string | null>(null);

  const messageTimer = useRef<number>();
  const { ask, dialog } = useConfirm();

  const categoryMap = useMemo(() => {
    return new Map(categories.map((c) => [c.id, c]));
  }, [categories]);

  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const monthlyTotal = (type: RecurringTransaction['type']) =>
    recurring.filter((r) => isLive(r) && r.type === type).reduce((sum, r) => sum + monthlyAmount(r), 0);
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

  const restarting = recurring.filter((r) => isRestarting(r, todayStr));

  const log = (items: { item: RecurringTransaction }[], mode: 'one' | 'all') => {
    setCatchUp(null);
    setLogging({ items, mode });
  };

  const commitLog = (items: { item: RecurringTransaction }[], mode: 'one' | 'all') => {
    setLogging(null);
    const count = logRecurring(items.map((i) => i.item.id), mode);
    announce(
      count > 0
        ? `Logged ${count} transaction${count === 1 ? '' : 's'}${items.length === 1 ? ` for ${items[0].item.title}` : ''}.`
        : 'Nothing was logged. Check that each transfer has an account to go to.'
    );
  };

  const skip = (item: RecurringTransaction, cycles: number) => {
    const changes = skipChanges(item, cycles);
    updateRecurring(item.id, changes);
    setSkipping(null);
    const isOver = isFinished({ ...item, ...changes });
    announce(
      `Skipped ${cycles} cycle${cycles === 1 ? '' : 's'} of ${item.title}. ${isOver ? 'It is finished.' : `Next due ${formatDate(changes.nextDueDate)}.`}`
    );
  };

  const undoSkip = (item: RecurringTransaction) => {
    const changes = undoSkipChanges(item);
    updateRecurring(item.id, changes);
    announce(`${item.title} is due on ${formatDate(changes.nextDueDate)} again.`);
  };

  const pause = (item: RecurringTransaction) => {
    updateRecurring(item.id, { active: false });
    announce(`Paused ${item.title}. It stays paused until you resume it.`);
  };

  const resume = (item: RecurringTransaction) => {
    const changes = resumeChanges(item, todayStr);
    updateRecurring(item.id, changes);
    announce(
      isFinished({ ...item, ...changes })
        ? `${item.title} ended while it was paused. Edit it to change when it ends.`
        : `${item.title} starts again. Next due ${formatDate(changes.nextDueDate)}.`
    );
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

  const handleDelete = (id: string, title: string) => {
    ask({
      title: 'Delete recurring item?',
      message: `"${title}" will stop here. Payments you already logged stay in the ledger.`,
      onConfirm: () => deleteRecurring(id),
    });
  };

  const handleEdit = (item: RecurringTransaction) => {
    setRecurringToEdit(item);
    setIsModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {dialog}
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

      {restarting.length > 0 && (
        <section aria-label="Starting again soon" className="card p-5 space-y-3">
          <h3 className="text-base font-semibold text-fg">Starting again soon</h3>
          <ul className="space-y-2">
            {restarting.map((item) => (
              <li key={item.id} className="p-3.5 rounded-xl bg-accent-soft border border-accent-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm font-semibold text-accent-text">
                  {item.title} starts again {item.nextDueDate === todayStr ? 'today' : `on ${formatDate(item.nextDueDate)}`}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => updateRecurring(item.id, { skip: undefined })} aria-label={`Keep ${item.title}`} className="btn btn-primary">
                    Keep
                  </button>
                  <button type="button" onClick={() => setSkipping(item)} aria-label={`Skip more of ${item.title}`} className="btn btn-secondary">
                    Skip more
                  </button>
                  <button type="button" onClick={() => pause(item)} aria-label={`Pause ${item.title} instead`} className="btn btn-secondary">
                    Pause
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <CardBillAlerts onOpenDraft={onOpenDraft} />
      <BillAlerts onOpenDraft={onOpenDraft} />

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
            {recurring.filter(isLive).length} active recurring items
          </div>
        </div>
      </div>

      <CalendarCard onSync={onSync} />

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
                Log them all at once, or use the buttons on each card.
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
          {[...recurring].sort((a, b) => Number(isFinished(a)) - Number(isFinished(b))).map((item) => {
            const cat = categoryMap.get(item.categoryId);
            const isTransfer = item.type === 'transfer';
            const isExpense = item.type === 'expense';
            const dates = dueDates(item, todayStr);
            const isOver = isFinished(item);
            const left = remainingPayments(item);
            const color = isTransfer ? '#64748b' : cat?.color || '#6366f1';
            const diffDays = differenceInCalendarDays(parseISO(item.nextDueDate), new Date());

            let dueBadge = (
              <span className="text-xs text-fg-muted font-medium">
                Due in {diffDays} day{diffDays !== 1 ? 's' : ''} ({formatDateDisplay(item.nextDueDate)})
              </span>
            );

            const skipped = currentSkip(item);
            const isSkipped = item.active && skipped !== null && diffDays > 0;
            if (isSkipped) {
              dueBadge = (
                <span className="text-xs text-fg-muted font-medium">
                  Skipped {skipped.cycles} cycle{skipped.cycles === 1 ? '' : 's'}, back on {formatDate(item.nextDueDate)}{' '}
                  <button
                    type="button"
                    onClick={() => undoSkip(item)}
                    aria-label={`Undo skipping ${item.title}`}
                    className="min-h-[28px] px-1 font-semibold text-accent-text hover:underline"
                  >
                    Undo
                  </button>
                </span>
              );
            }

            if (isOver) {
              dueBadge = (
                <span className="text-xs text-income-text font-semibold bg-income-soft px-2 py-0.5 rounded-md">
                  {skipped ? 'Skipped to the end' : 'Finished'}
                </span>
              );
            } else if (!item.active) {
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
                className={`card p-5 ${item.active && !isOver ? '' : '!bg-muted'}`}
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
                    <button
                      onClick={() => handleEdit(item)}
                      className="icon-btn hover:text-accent-text"
                      title="Edit"
                      aria-label={`Edit ${item.title}`}
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      onClick={() => handleDelete(item.id, item.title)}
                      className="icon-btn hover:text-expense-text"
                      title="Delete"
                      aria-label={`Delete ${item.title}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {left && (
                  <p className="mt-2 text-xs text-fg-muted">
                    <span className="font-semibold text-fg">{left.count} payment{left.count === 1 ? '' : 's'} left</span>, last on {formatDate(left.last)}.{' '}
                    {formatCurrency(left.count * item.amount, settings.currency, settings.showDecimals)} to go.
                  </p>
                )}

                {isOver && skipped && (
                  <button onClick={() => undoSkip(item)} aria-label={`Undo skipping ${item.title}`} className="btn btn-secondary w-full mt-3">
                    Undo skip
                  </button>
                )}

                {!item.active && !isOver && (
                  <button
                    onClick={() => resume(item)}
                    aria-label={`Resume ${item.title}`}
                    className="btn btn-primary w-full mt-3"
                  >
                    <Play size={15} aria-hidden="true" />
                    Resume
                  </button>
                )}

                {item.active && !isOver && (
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-[1fr_auto_auto] gap-2">
                    <button
                      onClick={() => (dates.length > 1 ? setCatchUp([{ item, dates }]) : log([{ item }], 'one'))}
                      disabled={!canLog(item)}
                      aria-label={`${paidLabel(item)}: ${item.title}`}
                      className={`btn px-2 sm:px-4 max-sm:col-span-2 ${dates.length > 0 ? 'btn-primary' : 'btn-secondary'}`}
                    >
                      <Check size={15} aria-hidden="true" className="max-[359px]:hidden" />
                      {paidLabel(item)}
                    </button>
                    <button
                      onClick={() => pause(item)}
                      aria-label={`Pause ${item.title}`}
                      className="btn btn-secondary px-2 sm:px-4"
                    >
                      <Pause size={15} aria-hidden="true" />
                      Pause
                    </button>
                    <button
                      onClick={() => setSkipping(item)}
                      aria-label={`Skip ${item.title}`}
                      className="btn btn-secondary px-2 sm:px-4"
                    >
                      <SkipForward size={15} aria-hidden="true" />
                      Skip
                    </button>
                    {!canLog(item) && (
                      <p className="col-span-full text-xs font-medium text-warn-text">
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

      {skipping && <SkipDialog item={skipping} onSkip={(cycles) => skip(skipping, cycles)} onClose={() => setSkipping(null)} />}
      {logging && (
        <FundsGate
          change={(txs) => [
            ...logging.items.flatMap(({ item }) => logCycles(item, logging.mode, todayStr, '', () => 'new').transactions),
            ...txs,
          ]}
          onReady={() => commitLog(logging.items, logging.mode)}
          onClose={() => setLogging(null)}
        />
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

