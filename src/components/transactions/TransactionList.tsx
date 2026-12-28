import React, { useEffect, useMemo, useState } from 'react';
import { DateField } from '../common/DateField';
import { 
  Search, 
  Plus, 
  Upload,
  Copy,
  Repeat,
  Trash2, 
  Edit3, 
  Image as ImageIcon, 
  X,
  FileSpreadsheet,
  RotateCcw,
  ListChecks,
  ArrowRightLeft,
  Shapes,
  Tag,
  ChevronDown,
  SlidersHorizontal
} from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { optionDot } from '../common/optionDot';
import { FilterState, Transaction } from '../../types';
import { balanceEffect } from '../../utils/accounts';
import { formatCurrency, formatDateDisplay, paymentMethodLabel, roundMoney } from '../../utils/formatters';
import { AccountFilter } from '../common/AccountFilter';
import { CategoryIcon } from '../common/CategoryIcon';
import { FundsGate } from '../common/FundsGate';
import { EmptyState } from '../common/EmptyState';
import { useTransactionDisplay } from '../common/useTransactionDisplay';
import { canRepeat, duplicateOf, TransactionDraft } from '../../utils/duplicate';
import { parseAmountFilter } from '../../utils/filters';
import { fundsWarning } from '../../utils/funds';
import { ownAmount, settlements, validSplits } from '../../utils/shares';
import { sharedCategoryType } from '../../utils/bulkActions';
import { format } from 'date-fns';
import { AddTagDialog, ChangeCategoryDialog, DeleteSelectedDialog } from './BulkActionDialogs';
import { MoveTransactionsDialog } from './MoveTransactionsDialog';

type BulkAction = 'move' | 'category' | 'tag' | 'delete';

interface TransactionListProps {
  onOpenAddModal: () => void;
  onEditTransaction: (tx: Transaction) => void;
  /** Opens the form for a new transaction with these values filled in. */
  onDuplicate: (draft: TransactionDraft) => void;
  onOpenCsvModal: () => void;
}

const ROWS_PER_STEP = 100;

export const TransactionList: React.FC<TransactionListProps> = ({
  onOpenAddModal,
  onEditTransaction,
  onDuplicate,
  onOpenCsvModal,
}) => {
  const { 
    transactions,
    filteredTransactions, 
    categories, 
    paymentMethods,
    settings, 
    filters, 
    setFilters, 
    resetFilters,
    deleteTransactions,
    addTransaction,
    accounts,
    goals,
    exportCSV
  } = useExpense();

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);

  // The one row that shows its details
  const [openId, setOpenId] = useState<string | null>(null);
  // Phones show only search and period until this is opened
  const [showFilters, setShowFilters] = useState(false);

  const display = useTransactionDisplay();

  // Selecting entries to change together
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<BulkAction | null>(null);
  const [bulkMessage, setBulkMessage] = useState('');
  // Only what is on screen can be changed, even if the filters change after selecting
  const selected = filteredTransactions.filter((tx) => selectedIds.has(tx.id));
  const allSelected = filteredTransactions.length > 0 && selected.length === filteredTransactions.length;
  // Transfers have two accounts and no category, so they can only be tagged or deleted here
  const movable = selected.filter((tx) => tx.type !== 'transfer');
  const canChangeCategory = sharedCategoryType(selected) !== null;

  const stopSelecting = () => {
    setIsSelecting(false);
    setSelectedIds(new Set());
    setBulkAction(null);
  };
  const finishBulk = (message: string) => {
    stopSelecting();
    setBulkMessage(message);
  };
  const toggleSelected = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  // Older entries can use methods that are no longer listed, such as "credit card"
  const unlistedMethods = useMemo(() => {
    const listed = new Set(paymentMethods.map((p) => p.id));
    const used = transactions.filter((tx) => tx.type !== 'transfer').map((tx) => tx.paymentMethod);
    return [...new Set(used)].filter((id) => !listed.has(id)).sort();
  }, [transactions, paymentMethods]);

  // A long ledger is drawn a part at a time, so old phones stay quick
  const [shownRows, setShownRows] = useState(ROWS_PER_STEP);
  useEffect(() => setShownRows(ROWS_PER_STEP), [filters]);

  // Group filtered transactions by date
  const groupedTransactions = useMemo(() => {
    const groups: Record<string, Transaction[]> = {};
    filteredTransactions.forEach((tx) => {
      const dateKey = tx.date;
      if (!groups[dateKey]) {
        groups[dateKey] = [];
      }
      groups[dateKey].push(tx);
    });

    return Object.entries(groups).map(([date, items]) => ({
      date,
      displayDate: formatDateDisplay(date),
      items,
      dayTotal: roundMoney(items.reduce((sum, tx) => sum + balanceEffect(tx, filters.accountId), 0)),
    }));
  }, [filteredTransactions, filters.accountId, settings.dateFormat]);

  // Whole days only, so that each day's total matches the rows under it
  const shownGroups = useMemo(() => {
    let rows = 0;
    return groupedTransactions.filter((group) => {
      const fits = rows < shownRows;
      rows += group.items.length;
      return fits;
    });
  }, [groupedTransactions, shownRows]);
  const hiddenRows = filteredTransactions.length - shownGroups.reduce((sum, group) => sum + group.items.length, 0);

  const money = (n: number) => formatCurrency(n, settings.currency, settings.showDecimals);
  const categoryNames = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const settledIds = useMemo(
    () => new Set(settlements(transactions).filter((s) => s.remaining === 0).map((s) => s.share.id)),
    [transactions]
  );

  const copyForToday = (tx: Transaction) => duplicateOf(tx, format(new Date(), 'yyyy-MM-dd'));

  /** Saves a copy at once, or opens the form if part of the original no longer exists. */
  const repeatToday = (tx: Transaction) => {
    const copy = { ...copyForToday(tx), id: 'new', createdAt: '' };
    // The form explains what is missing, or that the account cannot cover it
    if (
      !canRepeat(tx, accounts, categories) ||
      fundsWarning({ accounts, goals, transactions }, [copy, ...transactions], tx.accountId)
    ) {
      return onDuplicate(copyForToday(tx));
    }
    addTransaction(copyForToday(tx));
    setOpenId(null);
    setBulkMessage(
      `Added "${tx.title}" again for today, ${formatCurrency(tx.amount, settings.currency, settings.showDecimals)}.` +
        (filters.dateRange === 'last_month' ? ' It is in This Month.' : '')
    );
  };

  const hasAmountRange = filters.minAmount !== undefined || filters.maxAmount !== undefined;
  const isRangeReversed =
    filters.minAmount !== undefined && filters.maxAmount !== undefined && filters.minAmount > filters.maxAmount;

  const hasActiveFilters = 
    filters.searchQuery !== '' || 
    filters.accountId !== 'all' ||
    filters.categoryId !== 'all' || 
    filters.paymentMethod !== 'all' || 
    filters.type !== 'all' ||
    filters.receipt !== 'all' ||
    hasAmountRange ||
    filters.dateRange !== 'this_month';

  // Filters that phones tuck away
  const tuckedCount = [
    filters.accountId !== 'all',
    filters.type !== 'all',
    filters.categoryId !== 'all',
    filters.paymentMethod !== 'all',
    filters.receipt !== 'all',
    hasAmountRange,
    filters.sortBy !== 'date_desc',
  ].filter(Boolean).length;

  const pill = (isActive: boolean) => `pill-select ${isActive ? 'pill-select-active' : ''}`;

  return (
    <div className="space-y-5">
      {/* Search & Filter Header Bar */}
      <div className="card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-subtle" size={17} />
            <input
              type="text"
              placeholder="Search by title, notes, or tags..."
              value={filters.searchQuery}
              onChange={(e) => setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))}
              aria-label="Search transactions"
              className="w-full min-h-[44px] pl-10 pr-11 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
            />
            {filters.searchQuery && (
              <button
                onClick={() => setFilters((prev) => ({ ...prev, searchQuery: '' }))}
                aria-label="Clear search"
                className="icon-btn absolute right-1 top-1/2 -translate-y-1/2"
              >
                <X size={15} />
              </button>
            )}
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-2">
            <button
              onClick={onOpenCsvModal}
              aria-label="Import Statement"
              className="btn btn-secondary flex-1 sm:flex-none min-w-0 px-2 sm:px-4"
              title="Import bank statement CSV"
            >
              <Upload size={14} aria-hidden="true" className="max-[359px]:hidden" />
              <span>Import<span className="hidden sm:inline"> Statement</span></span>
            </button>

            <button
              onClick={exportCSV}
              aria-label="Export CSV"
              className="btn btn-secondary flex-1 sm:flex-none min-w-0 px-2 sm:px-4"
              title="Export visible list to CSV"
            >
              <FileSpreadsheet size={14} aria-hidden="true" className="max-[359px]:hidden" />
              <span>Export<span className="hidden sm:inline"> CSV</span></span>
            </button>

            <button
              onClick={() => {
                setBulkMessage('');
                if (isSelecting) stopSelecting();
                else setIsSelecting(true);
              }}
              aria-pressed={isSelecting}
              aria-label={isSelecting ? 'Cancel selecting' : 'Select'}
              className={`btn btn-secondary flex-1 sm:flex-none min-w-0 px-2 sm:px-4 ${isSelecting ? 'border-accent-vivid text-accent-text' : ''}`}
              title="Select transactions to change or delete together"
            >
              <ListChecks size={14} aria-hidden="true" className="max-[359px]:hidden" />
              <span>{isSelecting ? 'Cancel' : 'Select'}</span>
            </button>
          </div>
        </div>

        {/* Filter Dropdowns Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {/* Period Filter */}
          <div>
            <select
              value={filters.dateRange}
              onChange={(e) => setFilters((prev) => ({ ...prev, dateRange: e.target.value as FilterState['dateRange'] }))}
              aria-label="Period"
              className={pill(filters.dateRange !== 'this_month')}
            >
              <option value="this_month">Period: This Month</option>
              <option value="last_month">Period: Last Month</option>
              <option value="last_30_days">Period: Last 30 Days</option>
              <option value="this_year">Period: This Year</option>
              <option value="all">Period: All Time</option>
              <option value="custom">Period: Custom Range</option>
            </select>
          </div>

          <button
            onClick={() => setShowFilters(!showFilters)}
            aria-expanded={showFilters}
            aria-controls="more-filters"
            className={`sm:hidden h-11 px-3 rounded-full border text-xs flex items-center gap-2 transition-colors ${
              tuckedCount > 0
                ? 'border-accent-line bg-accent-soft text-accent-text font-semibold'
                : 'border-line-strong bg-surface text-fg-muted font-medium'
            }`}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span className="whitespace-nowrap">Filters{tuckedCount > 0 && ` (${tuckedCount})`}</span>
            <ChevronDown
              size={16}
              aria-hidden="true"
              className={`ml-auto text-fg-subtle transition-transform ${showFilters ? 'rotate-180' : ''}`}
            />
          </button>

          <div id="more-filters" className={showFilters ? 'contents' : 'hidden sm:contents'}>
            <div>
              <AccountFilter className="w-full" />
            </div>

            {/* Type Filter */}
            <div>
              <select
                value={filters.type}
                onChange={(e) => setFilters((prev) => ({ ...prev, type: e.target.value as FilterState['type'] }))}
                aria-label="Type"
                className={pill(filters.type !== 'all')}
              >
                <option value="all">All Types</option>
                <option value="expense">Expenses Only</option>
                <option value="income">Income Only</option>
                <option value="transfer">Transfers Only</option>
              </select>
            </div>

            {/* Category Filter */}
            <div>
              <select
                value={filters.categoryId}
                onChange={(e) => setFilters((prev) => ({ ...prev, categoryId: e.target.value }))}
                aria-label="Category"
                className={pill(filters.categoryId !== 'all')}
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id} style={optionDot(c.color)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Payment Method Filter */}
            <div>
              <select
                value={filters.paymentMethod}
                onChange={(e) => setFilters((prev) => ({ ...prev, paymentMethod: e.target.value }))}
                aria-label="Payment method"
                className={pill(filters.paymentMethod !== 'all')}
              >
                <option value="all">All Payment Methods</option>
                {paymentMethods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                {unlistedMethods.map((id) => (
                  <option key={id} value={id}>
                    {paymentMethodLabel(id, paymentMethods)} (older entries)
                  </option>
                ))}
              </select>
            </div>

            {/* Sort By Filter */}
            <div>
              <select
                value={filters.sortBy}
                onChange={(e) => setFilters((prev) => ({ ...prev, sortBy: e.target.value as FilterState['sortBy'] }))}
                aria-label="Sort by"
                className={pill(filters.sortBy !== 'date_desc')}
              >
                <option value="date_desc">Date: Newest First</option>
                <option value="date_asc">Date: Oldest First</option>
                <option value="amount_desc">Amount: Highest First</option>
                <option value="amount_asc">Amount: Lowest First</option>
              </select>
            </div>

            {/* Receipt Filter */}
            <div>
              <select
                value={filters.receipt}
                onChange={(e) => setFilters((prev) => ({ ...prev, receipt: e.target.value as FilterState['receipt'] }))}
                aria-label="Receipt"
                className={pill(filters.receipt !== 'all')}
              >
                <option value="all">Receipt: All</option>
                <option value="with">With Receipt</option>
                <option value="without">Without Receipt</option>
              </select>
            </div>

            {/* Amount Range */}
            <div role="group" aria-label="Amount range" className="col-span-2 lg:col-span-1 flex items-center gap-1.5">
              {(['minAmount', 'maxAmount'] as const).map((key) => (
                <input
                  key={key}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={filters[key] ?? ''}
                  onChange={(e) => setFilters((prev) => ({ ...prev, [key]: parseAmountFilter(e.target.value) }))}
                  placeholder={`${key === 'minAmount' ? 'Min' : 'Max'} ${settings.currency.symbol}`}
                  aria-label={key === 'minAmount' ? 'Minimum amount' : 'Maximum amount'}
                  aria-invalid={isRangeReversed || undefined}
                  aria-describedby={isRangeReversed ? 'range-hint' : undefined}
                  className={`h-11 sm:h-10 w-full min-w-0 px-3.5 rounded-full border text-xs outline-none transition-colors placeholder:text-fg-subtle focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 ${
                    filters[key] !== undefined
                      ? 'border-accent-line bg-accent-soft text-accent-text font-semibold'
                      : 'border-line-strong bg-surface text-fg font-medium'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {isRangeReversed && (
          <p id="range-hint" role="status" className="text-xs font-medium text-warn-text">
            The minimum amount is higher than the maximum, so nothing matches.
          </p>
        )}

        {/* Custom Date Range Pickers if custom selected */}
        {filters.dateRange === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 text-xs bg-muted p-2.5 rounded-xl border border-line animate-fade-in">
            <span className="text-fg-muted font-semibold">Custom Period Dates:</span>
            <DateField
              label="From date"
              value={filters.customStartDate || ''}
              onChange={(value) => setFilters((prev) => ({ ...prev, customStartDate: value }))}
              canClear
              className="h-10 px-2.5 bg-surface border border-line-strong rounded-lg font-medium text-fg"
            />
            <span className="text-fg-subtle">to</span>
            <DateField
              label="To date"
              value={filters.customEndDate || ''}
              onChange={(value) => setFilters((prev) => ({ ...prev, customEndDate: value }))}
              canClear
              className="h-10 px-2.5 bg-surface border border-line-strong rounded-lg font-medium text-fg"
            />
          </div>
        )}

        {/* Active Filters indicator */}
        {hasActiveFilters && (
          <div className="flex items-center justify-between pt-1 text-xs text-fg-muted">
            <span>
              Showing {filteredTransactions.length} transaction(s) matching filters
            </span>
            <button
              onClick={resetFilters}
              className="min-h-[36px] text-accent-text hover:underline font-semibold flex items-center gap-1 flex-shrink-0"
            >
              <RotateCcw size={12} />
              <span>Clear Filters</span>
            </button>
          </div>
        )}
      </div>

      {bulkMessage && (
        <p role="status" className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-income-soft border border-income-line text-income-text">
          {bulkMessage}
        </p>
      )}

      {/* Selection bar */}
      {isSelecting && (
        <div className="sticky top-[4.5rem] z-10 bg-surface px-4 py-3 rounded-2xl border border-accent-vivid space-y-2">
          <div className="flex items-center justify-between gap-3">
            <label className="min-h-[44px] flex items-center gap-2 text-xs font-semibold text-fg cursor-pointer">
              <input
                type="checkbox"
                checked={allSelected}
                disabled={filteredTransactions.length === 0}
                onChange={() => setSelectedIds(allSelected ? new Set() : new Set(filteredTransactions.map((tx) => tx.id)))}
                className="w-4 h-4 accent-accent"
              />
              Select all {filteredTransactions.length} shown
            </label>
            <div className="flex items-center gap-1">
              <span role="status" className="text-xs font-semibold text-fg-muted whitespace-nowrap">{selected.length} selected</span>
              <button onClick={stopSelecting} className="btn px-2 sm:px-3 text-fg-muted hover:text-fg hover:bg-muted">
                Cancel
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            <button onClick={() => setBulkAction('move')} disabled={movable.length === 0} className="btn btn-secondary px-3 sm:px-4">
              <ArrowRightLeft size={15} aria-hidden="true" className="flex-shrink-0 max-[359px]:hidden" />
              Move account
            </button>
            <button
              onClick={() => setBulkAction('category')}
              disabled={!canChangeCategory}
              aria-describedby="bulk-hint"
              className="btn btn-secondary px-3 sm:px-4"
            >
              <Shapes size={15} aria-hidden="true" className="flex-shrink-0 max-[359px]:hidden" />
              Category
            </button>
            <button onClick={() => setBulkAction('tag')} disabled={selected.length === 0} className="btn btn-secondary px-3 sm:px-4">
              <Tag size={15} aria-hidden="true" className="flex-shrink-0 max-[359px]:hidden" />
              Add tag
            </button>
            <button
              onClick={() => setBulkAction('delete')}
              disabled={selected.length === 0}
              className="btn btn-secondary px-3 sm:px-4 text-expense-text"
            >
              <Trash2 size={15} aria-hidden="true" className="flex-shrink-0 max-[359px]:hidden" />
              Delete
            </button>
          </div>
          <p id="bulk-hint" className="text-xs text-fg-muted">
            {selected.length > 0 && !canChangeCategory
              ? `To change the category, select only expenses or only income.${
                  movable.length > 0 && movable.length < selected.length ? ' Moving skips the transfers.' : ''
                }`
              : 'Use the filters above to find entries. Set the period to All Time to include older ones.'}
          </p>
        </div>
      )}

      {bulkAction === 'move' && movable.length > 0 && (
        <MoveTransactionsDialog transactions={movable} onClose={() => setBulkAction(null)} onMoved={finishBulk} />
      )}
      {bulkAction === 'category' && canChangeCategory && (
        <ChangeCategoryDialog transactions={selected} onClose={() => setBulkAction(null)} onDone={finishBulk} />
      )}
      {bulkAction === 'tag' && selected.length > 0 && (
        <AddTagDialog transactions={selected} onClose={() => setBulkAction(null)} onDone={finishBulk} />
      )}
      {bulkAction === 'delete' && selected.length > 0 && (
        <DeleteSelectedDialog transactions={selected} onClose={() => setBulkAction(null)} onDone={stopSelecting} />
      )}

      {/* Transaction Records List */}
      {groupedTransactions.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Search}
            title="No transactions match your current filters."
            description="Try adjusting your filters, date range, or add a new transaction."
          >
            {hasActiveFilters ? (
              <button onClick={resetFilters} className="btn btn-secondary">
                Clear Filters
              </button>
            ) : (
              <button onClick={onOpenAddModal} className="btn btn-primary">
                <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
                Add Transaction
              </button>
            )}
          </EmptyState>
        </div>
      ) : (
        <div className="space-y-4">
          {shownGroups.map((group) => (
            <div key={group.date} className="card overflow-hidden">
              {/* Date Group Header */}
              <div className="px-4 py-2.5 bg-muted border-b border-line flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-fg">{group.displayDate}</span>
                <span
                  className={`font-semibold ${
                    group.dayTotal >= 0 ? 'text-income-text': 'text-fg-muted'
                  }`}
                >
                  Net: {formatCurrency(group.dayTotal, settings.currency, settings.showDecimals)}
                </span>
              </div>

              {/* Transactions in Date Group */}
              <div className="divide-y divide-line">
                {group.items.map((tx) => {
                  const view = display(tx);
                  const isOpen = openId === tx.id;
                  const detailsId = `tx-details-${tx.id}`;

                  return (
                    <div key={tx.id}>
                      <div className="flex items-center gap-1 px-3 sm:px-4 hover:bg-muted/60 transition-colors">
                        {isSelecting && (
                          <label className="w-10 h-11 -ml-3 flex-shrink-0 flex items-center justify-center cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedIds.has(tx.id)}
                              onChange={() => toggleSelected(tx.id)}
                              aria-label={`Select ${tx.title}`}
                              className="w-4 h-4 accent-accent"
                            />
                          </label>
                        )}
                        {/* The row opens its details */}
                        <button
                          onClick={() => setOpenId(isOpen ? null : tx.id)}
                          aria-expanded={isOpen}
                          aria-controls={isOpen ? detailsId : undefined}
                          className="flex-1 min-w-0 min-h-[64px] py-2.5 flex items-center gap-3 sm:gap-3.5 text-left rounded-xl"
                        >
                          <span
                            className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                            style={{ backgroundColor: `${view.color}20`, color: view.color }}
                          >
                            <CategoryIcon name={view.icon} size={19} />
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="flex items-center gap-1.5">
                              <span className="text-sm font-medium text-fg truncate">{tx.title}</span>
                              {tx.receiptUrl && (
                                <span className="text-fg-subtle flex-shrink-0">
                                  <ImageIcon size={13} aria-hidden="true" />
                                  <span className="sr-only">Has a receipt</span>
                                </span>
                              )}
                            </span>
                            <span className="block mt-0.5 text-xs text-fg-subtle truncate">
                              {view.categoryName} · {view.accountLabel}
                            </span>
                          </span>
                          <span className={`text-sm sm:text-base font-semibold tracking-tight flex-shrink-0 ${view.amountClass}`}>
                            {view.amountText}
                          </span>
                          <ChevronDown
                            size={16}
                            aria-hidden="true"
                            className={`text-fg-subtle flex-shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                          />
                        </button>

                        {/* On phones these are in the opened row */}
                        <div className="hidden sm:flex items-center">
                          <button
                            onClick={() => onDuplicate(copyForToday(tx))}
                            aria-label={`Copy and edit ${tx.title}`}
                            className="icon-btn hover:text-accent-text"
                            title="Copy and edit"
                          >
                            <Copy size={16} aria-hidden="true" />
                          </button>
                          <button
                            onClick={() => onEditTransaction(tx)}
                            aria-label={`Edit ${tx.title}`}
                            className="icon-btn hover:text-accent-text"
                            title="Edit"
                          >
                            <Edit3 size={16} aria-hidden="true" />
                          </button>
                          <button
                            onClick={() => setDeletingId(tx.id)}
                            aria-label={`Delete ${tx.title}`}
                            className="icon-btn hover:text-expense-text"
                            title="Delete"
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div id={detailsId} className="px-3 sm:px-4 pb-4 pt-1 sm:pl-[4.375rem] space-y-3 text-xs animate-fade-in">
                          <dl className="grid grid-cols-2 sm:flex sm:flex-wrap gap-x-8 gap-y-3 p-3 rounded-xl bg-muted">
                            <div className="min-w-0">
                              <dt className="text-fg-subtle">{tx.type === 'transfer' ? 'Accounts' : 'Account'}</dt>
                              <dd className="mt-0.5 font-medium text-fg break-words">{view.accountLabel}</dd>
                            </div>
                            {tx.type !== 'transfer' && (
                              <div className="min-w-0">
                                <dt className="text-fg-subtle">Payment method</dt>
                                <dd className="mt-0.5 font-medium text-fg break-words">
                                  {paymentMethodLabel(tx.paymentMethod, paymentMethods)}
                                </dd>
                              </div>
                            )}
                            {validSplits(tx) && (
                              <div className="col-span-2 min-w-0">
                                <dt className="text-fg-subtle">Split across</dt>
                                <dd className="mt-0.5 font-medium text-fg break-words">
                                  {validSplits(tx)!
                                    .map((p) => `${categoryNames.get(p.categoryId) ?? 'Uncategorized'} ${money(p.amount)}`)
                                    .join(', ')}
                                </dd>
                              </div>
                            )}
                            {tx.type === 'expense' && tx.owed && (
                              <div className="col-span-2 min-w-0">
                                <dt className="text-fg-subtle">Your share {money(ownAmount(tx))}. Others owe</dt>
                                <dd className="mt-0.5 font-medium text-fg break-words">
                                  {tx.owed.map((s) => `${s.person} ${money(s.amount)}${settledIds.has(s.id) ? ' (paid back)' : ''}`).join(', ')}
                                </dd>
                              </div>
                            )}
                            {tx.notes && (
                              <div className="col-span-2 min-w-0">
                                <dt className="text-fg-subtle">Notes</dt>
                                <dd className="mt-0.5 font-medium text-fg break-words">{tx.notes}</dd>
                              </div>
                            )}
                            {tx.tags && tx.tags.length > 0 && (
                              <div className="col-span-2 min-w-0">
                                <dt className="text-fg-subtle">Tags</dt>
                                <dd className="mt-0.5 font-medium text-fg break-words">{tx.tags.join(', ')}</dd>
                              </div>
                            )}
                          </dl>
                          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                            <button onClick={() => repeatToday(tx)} className="btn btn-secondary px-2 sm:px-4">
                              <Repeat size={15} aria-hidden="true" />
                              Repeat today
                            </button>
                            <button onClick={() => onDuplicate(copyForToday(tx))} className="btn btn-secondary px-2 sm:hidden">
                              <Copy size={15} aria-hidden="true" />
                              Copy and edit
                            </button>
                            {tx.receiptUrl && (
                              <button
                                onClick={() => setPreviewReceiptUrl(tx.receiptUrl || null)}
                                className="btn btn-secondary px-2 sm:px-4 max-sm:order-last max-sm:col-span-2"
                              >
                                <ImageIcon size={15} aria-hidden="true" />
                                View receipt
                              </button>
                            )}
                            <button onClick={() => onEditTransaction(tx)} className="btn btn-secondary px-2 sm:hidden">
                              <Edit3 size={15} aria-hidden="true" />
                              Edit
                            </button>
                            <button
                              onClick={() => setDeletingId(tx.id)}
                              className="btn btn-secondary px-2 sm:hidden text-expense-text"
                            >
                              <Trash2 size={15} aria-hidden="true" />
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {hiddenRows > 0 && (
            <button onClick={() => setShownRows((n) => n + ROWS_PER_STEP)} className="btn btn-secondary w-full">
              Show more ({hiddenRows} left)
            </button>
          )}
        </div>
      )}

      {deletingId && (
        <FundsGate
          change={(txs) => txs.filter((tx) => tx.id !== deletingId)}
          kinds={['short']}
          onReady={() => {
            deleteTransactions(new Set([deletingId])); // offers Undo
            setDeletingId(null);
          }}
          onClose={() => setDeletingId(null)}
        />
      )}

      {/* Receipt Preview Lightbox Modal */}
      {previewReceiptUrl && (
        <div 
          className="!m-0 fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={() => setPreviewReceiptUrl(null)}
        >
          <div 
            className="relative max-w-xl max-h-[85vh] bg-surface p-2 rounded-2xl overflow-hidden shadow-overlay border border-line"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setPreviewReceiptUrl(null)}
              aria-label="Close"
              className="absolute top-4 right-4 p-3 bg-black/70 hover:bg-black text-white rounded-full transition-colors"
            >
              <X size={18} />
            </button>
            <img
              src={previewReceiptUrl}
              alt="Receipt Full Preview"
              className="max-h-[80vh] w-auto object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};

