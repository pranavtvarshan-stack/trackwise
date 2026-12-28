import React, { useState, useMemo } from 'react';
import { 
  Search, 
  Plus, 
  Upload,
  Trash2, 
  Edit3, 
  Image as ImageIcon, 
  X,
  FileSpreadsheet,
  RotateCcw,
  ListChecks,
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
import { EmptyState } from '../common/EmptyState';
import { useTransactionDisplay } from '../common/useTransactionDisplay';
import { MoveTransactionsDialog } from './MoveTransactionsDialog';

interface TransactionListProps {
  onOpenAddModal: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onOpenCsvModal: () => void;
}

export const TransactionList: React.FC<TransactionListProps> = ({
  onOpenAddModal,
  onEditTransaction,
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
    deleteTransaction,
    exportCSV
  } = useExpense();

  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);

  // The one row that shows its details
  const [openId, setOpenId] = useState<string | null>(null);
  // Phones show only search and period until this is opened
  const [showFilters, setShowFilters] = useState(false);

  const display = useTransactionDisplay();

  // Selecting entries to move to another account
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [isMoveOpen, setIsMoveOpen] = useState(false);
  const [moveMessage, setMoveMessage] = useState('');
  const selectable = useMemo(() => filteredTransactions.filter((tx) => tx.type !== 'transfer'), [filteredTransactions]);
  // Only what is on screen can be moved, even if the filters change after selecting
  const selected = selectable.filter((tx) => selectedIds.has(tx.id));
  const allSelected = selectable.length > 0 && selected.length === selectable.length;

  const stopSelecting = () => {
    setIsSelecting(false);
    setSelectedIds(new Set());
    setIsMoveOpen(false);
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
  }, [filteredTransactions, filters.accountId]);

  const handleDelete = (id: string, title: string) => {
    if (confirm(`Are you sure you want to delete "${title}"?`)) {
      deleteTransaction(id);
    }
  };

  const hasActiveFilters = 
    filters.searchQuery !== '' || 
    filters.accountId !== 'all' ||
    filters.categoryId !== 'all' || 
    filters.paymentMethod !== 'all' || 
    filters.type !== 'all' ||
    filters.dateRange !== 'this_month';

  // Filters that phones tuck away
  const tuckedCount = [
    filters.accountId !== 'all',
    filters.type !== 'all',
    filters.categoryId !== 'all',
    filters.paymentMethod !== 'all',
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
                setMoveMessage('');
                if (isSelecting) stopSelecting();
                else setIsSelecting(true);
              }}
              aria-pressed={isSelecting}
              aria-label={isSelecting ? 'Cancel selecting' : 'Select'}
              className={`btn btn-secondary flex-1 sm:flex-none min-w-0 px-2 sm:px-4 ${isSelecting ? 'border-accent-vivid text-accent-text' : ''}`}
              title="Select transactions to move to another account"
            >
              <ListChecks size={14} aria-hidden="true" className="max-[359px]:hidden" />
              <span>{isSelecting ? 'Cancel' : 'Select'}</span>
            </button>
          </div>
        </div>

        {/* Filter Dropdowns Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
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
          </div>
        </div>

        {/* Custom Date Range Pickers if custom selected */}
        {filters.dateRange === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 text-xs bg-muted p-2.5 rounded-xl border border-line animate-fade-in">
            <span className="text-fg-muted font-semibold">Custom Period Dates:</span>
            <input
              type="date"
              value={filters.customStartDate || ''}
              onChange={(e) => setFilters((prev) => ({ ...prev, customStartDate: e.target.value }))}
              className="h-10 px-2.5 bg-surface border border-line-strong rounded-lg font-medium text-fg outline-none"
            />
            <span className="text-fg-subtle">to</span>
            <input
              type="date"
              value={filters.customEndDate || ''}
              onChange={(e) => setFilters((prev) => ({ ...prev, customEndDate: e.target.value }))}
              className="h-10 px-2.5 bg-surface border border-line-strong rounded-lg font-medium text-fg outline-none"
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
              <span>Reset Filters</span>
            </button>
          </div>
        )}
      </div>

      {moveMessage && (
        <p role="status" className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-income-soft border border-income-line text-income-text">
          {moveMessage}
        </p>
      )}

      {/* Selection bar */}
      {isSelecting && (
        <div className="sticky top-[4.5rem] z-10 bg-surface px-4 py-3 rounded-2xl border border-accent-vivid space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-fg cursor-pointer">
              <input
                type="checkbox"
                checked={allSelected}
                disabled={selectable.length === 0}
                onChange={() => setSelectedIds(allSelected ? new Set() : new Set(selectable.map((tx) => tx.id)))}
                className="w-4 h-4 accent-accent"
              />
              Select all {selectable.length} shown
            </label>
            <div className="flex items-center gap-2">
              <button
                onClick={stopSelecting}
                className="btn text-fg-muted hover:text-fg hover:bg-muted"
              >
                Cancel
              </button>
              <button
                onClick={() => setIsMoveOpen(true)}
                disabled={selected.length === 0}
                className="btn btn-primary"
              >
                Move {selected.length} to another account
              </button>
            </div>
          </div>
          <p className="text-xs text-fg-muted">
            Use the filters above to find entries. Set the period to All Time to include older ones. Transfers cannot be
            moved here; edit them one at a time.
          </p>
        </div>
      )}

      {isMoveOpen && selected.length > 0 && (
        <MoveTransactionsDialog
          transactions={selected}
          onClose={() => setIsMoveOpen(false)}
          onMoved={(message) => {
            stopSelecting();
            setMoveMessage(message);
          }}
        />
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
          {groupedTransactions.map((group) => (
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
                          <input
                            type="checkbox"
                            checked={tx.type !== 'transfer' && selectedIds.has(tx.id)}
                            disabled={tx.type === 'transfer'}
                            onChange={() => toggleSelected(tx.id)}
                            aria-label={`Select ${tx.title}`}
                            className="w-4 h-4 mr-2 flex-shrink-0 accent-accent disabled:opacity-30"
                          />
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
                            onClick={() => onEditTransaction(tx)}
                            aria-label={`Edit ${tx.title}`}
                            className="icon-btn hover:text-accent-text"
                            title="Edit"
                          >
                            <Edit3 size={16} aria-hidden="true" />
                          </button>
                          <button
                            onClick={() => handleDelete(tx.id, tx.title)}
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
                          <div className={`flex flex-wrap gap-2 ${tx.receiptUrl ? '' : 'sm:hidden'}`}>
                            {tx.receiptUrl && (
                              <button
                                onClick={() => setPreviewReceiptUrl(tx.receiptUrl || null)}
                                className="btn btn-secondary flex-1 sm:flex-none"
                              >
                                <ImageIcon size={15} aria-hidden="true" />
                                View receipt
                              </button>
                            )}
                            <button onClick={() => onEditTransaction(tx)} className="btn btn-secondary flex-1 sm:hidden">
                              <Edit3 size={15} aria-hidden="true" />
                              Edit
                            </button>
                            <button
                              onClick={() => handleDelete(tx.id, tx.title)}
                              className="btn btn-secondary flex-1 sm:hidden text-expense-text"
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
        </div>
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

