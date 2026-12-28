import React, { useState, useMemo } from 'react';
import { 
  Search, 
  Plus, 
  Upload,
  Trash2, 
  Edit3, 
  Image as ImageIcon, 
  Tag as TagIcon,
  X,
  FileSpreadsheet,
  RotateCcw,
  ListChecks
} from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { FilterState, Transaction } from '../../types';
import { balanceEffect } from '../../utils/accounts';
import { formatCurrency, formatDateDisplay, paymentMethodLabel, roundMoney } from '../../utils/formatters';
import { AccountFilter } from '../common/AccountFilter';
import { CategoryIcon } from '../common/CategoryIcon';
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

  return (
    <div className="space-y-6">
      {/* Search & Filter Header Bar */}
      <div className="bg-white/90 dark:bg-slate-900/80 backdrop-blur-md p-4 sm:p-5 rounded-2xl border border-slate-200/70 dark:border-slate-800/80 shadow-[0_2px_16px_rgba(0,0,0,0.03)] space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" size={17} />
            <input
              type="text"
              placeholder="Search by title, notes, or tags..."
              value={filters.searchQuery}
              onChange={(e) => setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))}
              className="w-full pl-10 pr-4 py-2 bg-slate-50/80 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/80 text-slate-900 dark:text-white rounded-xl text-xs sm:text-sm outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-medium placeholder-slate-400 dark:placeholder-slate-500"
            />
            {filters.searchQuery && (
              <button
                onClick={() => setFilters((prev) => ({ ...prev, searchQuery: '' }))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
              >
                <X size={15} />
              </button>
            )}
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-2">
            <button
              onClick={onOpenCsvModal}
              className="px-3.5 py-2 bg-emerald-50/80 dark:bg-emerald-950/60 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition active:scale-95"
              title="Import bank statement CSV"
            >
              <Upload size={14} />
              <span className="hidden sm:inline">Import Statement</span>
            </button>

            <button
              onClick={exportCSV}
              className="px-3.5 py-2 bg-slate-100/80 dark:bg-slate-800/80 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700/60 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition active:scale-95"
              title="Export visible list to CSV"
            >
              <FileSpreadsheet size={14} />
              <span className="hidden sm:inline">Export CSV</span>
            </button>

            <button
              onClick={() => {
                setMoveMessage('');
                if (isSelecting) stopSelecting();
                else setIsSelecting(true);
              }}
              aria-pressed={isSelecting}
              className="px-3.5 py-2 bg-slate-100/80 dark:bg-slate-800/80 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700/60 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition active:scale-95"
              title="Select transactions to move to another account"
            >
              <ListChecks size={14} />
              <span className="hidden sm:inline">{isSelecting ? 'Cancel' : 'Select'}</span>
            </button>

            <button
              onClick={onOpenAddModal}
              className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-indigo-500/25 transition-all active:scale-95"
            >
              <Plus size={15} strokeWidth={2.5} />
              <span>Add Transaction</span>
            </button>
          </div>
        </div>

        {/* Filter Dropdowns Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <AccountFilter className="w-full" />

          {/* Period Filter */}
          <div>
            <select
              value={filters.dateRange}
              onChange={(e) => setFilters((prev) => ({ ...prev, dateRange: e.target.value as FilterState['dateRange'] }))}
              className="w-full p-2 bg-indigo-50/70 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/80 rounded-xl font-bold text-indigo-900 dark:text-indigo-300 outline-none"
            >
              <option value="this_month">Period: This Month</option>
              <option value="last_month">Period: Last Month</option>
              <option value="last_30_days">Period: Last 30 Days</option>
              <option value="this_year">Period: This Year</option>
              <option value="all">Period: All Time</option>
              <option value="custom">Period: Custom Range</option>
            </select>
          </div>

          {/* Type Filter */}
          <div>
            <select
              value={filters.type}
              onChange={(e) => setFilters((prev) => ({ ...prev, type: e.target.value as FilterState['type'] }))}
              className="w-full p-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-xl font-medium text-slate-700 dark:text-slate-300 outline-none"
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
              className="w-full p-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-xl font-medium text-slate-700 dark:text-slate-300 outline-none"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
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
              className="w-full p-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-xl font-medium text-slate-700 dark:text-slate-300 outline-none"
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
              className="w-full p-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-xl font-medium text-slate-700 dark:text-slate-300 outline-none"
            >
              <option value="date_desc">Date: Newest First</option>
              <option value="date_asc">Date: Oldest First</option>
              <option value="amount_desc">Amount: Highest First</option>
              <option value="amount_asc">Amount: Lowest First</option>
            </select>
          </div>
        </div>

        {/* Custom Date Range Pickers if custom selected */}
        {filters.dateRange === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 text-xs bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 animate-fade-in">
            <span className="text-slate-600 dark:text-slate-300 font-semibold">Custom Period Dates:</span>
            <input
              type="date"
              value={filters.customStartDate || ''}
              onChange={(e) => setFilters((prev) => ({ ...prev, customStartDate: e.target.value }))}
              className="p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-medium text-slate-700 dark:text-slate-200 outline-none"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={filters.customEndDate || ''}
              onChange={(e) => setFilters((prev) => ({ ...prev, customEndDate: e.target.value }))}
              className="p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-medium text-slate-700 dark:text-slate-200 outline-none"
            />
          </div>
        )}

        {/* Active Filters indicator */}
        {hasActiveFilters && (
          <div className="flex items-center justify-between pt-1 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Showing {filteredTransactions.length} transaction(s) matching filters
            </span>
            <button
              onClick={resetFilters}
              className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 font-semibold flex items-center gap-1"
            >
              <RotateCcw size={12} />
              <span>Reset Filters</span>
            </button>
          </div>
        )}
      </div>

      {moveMessage && (
        <p role="status" className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
          {moveMessage}
        </p>
      )}

      {/* Selection bar */}
      {isSelecting && (
        <div className="sticky top-2 z-20 bg-white dark:bg-slate-900 px-4 py-3 rounded-2xl border border-indigo-200 dark:border-indigo-800 shadow-md space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={allSelected}
                disabled={selectable.length === 0}
                onChange={() => setSelectedIds(allSelected ? new Set() : new Set(selectable.map((tx) => tx.id)))}
                className="w-4 h-4 accent-indigo-600"
              />
              Select all {selectable.length} shown
            </label>
            <div className="flex items-center gap-2">
              <button
                onClick={stopSelecting}
                className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
              >
                Cancel
              </button>
              <button
                onClick={() => setIsMoveOpen(true)}
                disabled={selected.length === 0}
                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-xl text-xs font-bold transition"
              >
                Move {selected.length} to another account
              </button>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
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
        <div className="bg-white dark:bg-slate-900/80 p-12 text-center rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
          <p className="text-base font-semibold text-slate-700 dark:text-slate-300">No transactions match your current filters.</p>
          <p className="text-xs text-slate-400 dark:text-slate-500">Try adjusting your filters, date range, or add a new transaction.</p>
          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold rounded-xl transition"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {groupedTransactions.map((group) => (
            <div key={group.date} className="bg-white/90 dark:bg-slate-900/80 backdrop-blur-md rounded-2xl border border-slate-200/70 dark:border-slate-800/80 shadow-[0_2px_16px_rgba(0,0,0,0.03)] overflow-hidden">
              {/* Date Group Header */}
              <div className="px-5 py-3 bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-300 tracking-wide">{group.displayDate}</span>
                <span
                  className={`font-semibold ${
                    group.dayTotal >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Net: {formatCurrency(group.dayTotal, settings.currency, settings.showDecimals)}
                </span>
              </div>

              {/* Transactions in Date Group */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {group.items.map((tx) => {
                  const view = display(tx);

                  return (
                    <div
                      key={tx.id}
                      className="p-3 sm:p-4 flex items-center justify-between gap-2.5 sm:gap-4 hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition group"
                    >
                      {/* Left: Icon & Info */}
                      <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                        {isSelecting && (
                          <input
                            type="checkbox"
                            checked={tx.type !== 'transfer' && selectedIds.has(tx.id)}
                            disabled={tx.type === 'transfer'}
                            onChange={() => toggleSelected(tx.id)}
                            aria-label={`Select ${tx.title}`}
                            className="w-4 h-4 flex-shrink-0 accent-indigo-600 disabled:opacity-30"
                          />
                        )}
                        <div
                          className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center flex-shrink-0"
                          style={{ backgroundColor: `${view.color}20`, color: view.color }}
                        >
                          <CategoryIcon name={view.icon} size={18} className="sm:w-5 sm:h-5" />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 sm:gap-2">
                            <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                              {tx.title}
                            </h4>
                            {tx.receiptUrl && (
                              <button
                                onClick={() => setPreviewReceiptUrl(tx.receiptUrl || null)}
                                className="text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition"
                                title="View attached receipt"
                              >
                                <ImageIcon size={13} />
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 mt-0.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-slate-600 dark:text-slate-300">{view.categoryName}</span>
                            <span>•</span>
                            <span className="inline-flex items-center px-1.5 rounded-md font-bold text-[10px] bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                              {view.accountLabel}
                            </span>
                            {tx.type !== 'transfer' && (
                              <>
                                <span>•</span>
                                <span>{paymentMethodLabel(tx.paymentMethod, paymentMethods)}</span>
                              </>
                            )}

                            {tx.notes && (
                              <>
                                <span>•</span>
                                <span className="text-slate-400 dark:text-slate-500 truncate max-w-[110px] sm:max-w-[200px]" title={tx.notes}>
                                  {tx.notes}
                                </span>
                              </>
                            )}
                          </div>

                          {/* Tags */}
                          {tx.tags && tx.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {tx.tags.map((tag) => (
                                <span
                                  key={tag}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[9px] sm:text-[10px] font-semibold rounded-md"
                                >
                                  <TagIcon size={8} className="text-slate-400 dark:text-slate-500" />
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right: Amount & Actions */}
                      <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
                        <div className="text-right">
                          <span
                            className={`text-sm sm:text-base font-bold tracking-tight ${view.amountClass}`}
                          >
                            {view.amountText}
                          </span>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition">
                          <button
                            onClick={() => onEditTransaction(tx)}
                            className="p-1.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
                            title="Edit"
                          >
                            <Edit3 size={16} />
                          </button>
                          <button
                            onClick={() => handleDelete(tx.id, tx.title)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
                            title="Delete"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-sm"
          onClick={() => setPreviewReceiptUrl(null)}
        >
          <div 
            className="relative max-w-xl max-h-[85vh] bg-white dark:bg-slate-900 p-2 rounded-2xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setPreviewReceiptUrl(null)}
              className="absolute top-4 right-4 p-2 bg-slate-900/60 hover:bg-slate-900 text-white rounded-full transition"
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

