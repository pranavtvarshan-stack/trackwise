import React, { useState, useMemo, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { 
  Download, 
  X, 
  Calendar, 
  FileSpreadsheet, 
  Printer,
  Check,
  Layers,
  Landmark
} from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { FIELD_CLASS } from '../common/formStyles';
import { formatCurrency } from '../../utils/formatters';
import { exportTransactionsAsCSV } from '../../utils/storage';
import { buildMonthlySummary, MonthlySummary, summaryMonths } from '../../utils/monthlySummary';
import { MonthlySummarySheet } from './MonthlySummarySheet';
import { DateRangePreset, FilterState } from '../../types';
import { computeTotals, filterByAccount } from '../../utils/accounts';
import { 
  startOfMonth, 
  endOfMonth, 
  subMonths, 
  startOfYear, 
  endOfYear, 
  subDays, 
  parseISO, 
  isWithinInterval, 
  format 
} from 'date-fns';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ isOpen, onClose }) => {
  const { 
    transactions, 
    categories, 
    paymentMethods, 
    settings, 
    filters,
    budgets,
    overallBudget,
    accounts,
    accountBalances,
    totalBalance
  } = useExpense();

  const [selectedPeriod, setSelectedPeriod] = useState<DateRangePreset>('this_month');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [selectedType, setSelectedType] = useState<FilterState['type']>('all');
  const [selectedAccount, setSelectedAccount] = useState<string>('all');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [mode, setMode] = useState<'csv' | 'summary'>('csv');
  const today = format(new Date(), 'yyyy-MM-dd');
  const [summaryMonth, setSummaryMonth] = useState(today.slice(0, 7));
  const [sheet, setSheet] = useState<MonthlySummary | null>(null);
  const months = useMemo(() => summaryMonths(transactions, today), [transactions, today]);

  // Sync initial period from global filters whenever modal opens
  useEffect(() => {
    if (!isOpen) setSheet(null);
    if (isOpen) {
      setMode('csv');
      setSummaryMonth(format(new Date(), 'yyyy-MM'));
      setSelectedPeriod(filters.dateRange || 'this_month');
      setCustomStart(filters.customStartDate || format(subDays(new Date(), 30), 'yyyy-MM-dd'));
      setCustomEnd(filters.customEndDate || format(new Date(), 'yyyy-MM-dd'));
      setSelectedType(filters.type || 'all');
      setSelectedAccount(filters.accountId);
    }
  }, [isOpen, filters]);

  // Compute matching transactions for the selected export period
  const { matchingTransactions, periodLabel, dateRangeDescription, fileSlug, totalExpenses, totalIncome } = useMemo(() => {
    const now = new Date();
    let startDate: Date | null = null;
    let endDate: Date | null = null;
    let pLabel = 'This Month';
    let rangeDesc = '';
    let slug = 'this_month';

    switch (selectedPeriod) {
      case 'this_month':
        startDate = startOfMonth(now);
        endDate = endOfMonth(now);
        pLabel = `This Month (${format(now, 'MMMM yyyy')})`;
        rangeDesc = `${format(startDate, 'dd MMM yyyy')} - ${format(endDate, 'dd MMM yyyy')}`;
        slug = `this_month_${format(now, 'yyyy-MM')}`;
        break;
      case 'last_month': {
        const lastMonth = subMonths(now, 1);
        startDate = startOfMonth(lastMonth);
        endDate = endOfMonth(lastMonth);
        pLabel = `Last Month (${format(lastMonth, 'MMMM yyyy')})`;
        rangeDesc = `${format(startDate, 'dd MMM yyyy')} - ${format(endDate, 'dd MMM yyyy')}`;
        slug = `last_month_${format(lastMonth, 'yyyy-MM')}`;
        break;
      }
      case 'last_30_days':
        startDate = subDays(now, 30);
        endDate = now;
        pLabel = 'Last 30 Days';
        rangeDesc = `${format(startDate, 'dd MMM yyyy')} - ${format(endDate, 'dd MMM yyyy')}`;
        slug = 'last_30_days';
        break;
      case 'this_year':
        startDate = startOfYear(now);
        endDate = endOfYear(now);
        pLabel = `This Year (${format(now, 'yyyy')})`;
        rangeDesc = `${format(startDate, 'dd MMM yyyy')} - ${format(endDate, 'dd MMM yyyy')}`;
        slug = `year_${format(now, 'yyyy')}`;
        break;
      case 'custom':
        if (customStart) startDate = parseISO(customStart);
        if (customEnd) endDate = parseISO(customEnd);
        pLabel = 'Custom Period';
        rangeDesc = `${customStart || 'Start'} to ${customEnd || 'End'}`;
        slug = `custom_${customStart || 'start'}_to_${customEnd || 'end'}`;
        break;
      case 'all':
      default:
        startDate = null;
        endDate = null;
        pLabel = 'All Time';
        rangeDesc = 'All Recorded Transactions';
        slug = 'all_time';
        break;
    }

    const matched = filterByAccount(transactions, selectedAccount).filter((tx) => {
      // Filter by type
      if (selectedType !== 'all' && tx.type !== selectedType) {
        return false;
      }

      // Filter by date interval
      if (startDate || endDate) {
        try {
          const txDate = parseISO(tx.date);
          if (startDate && endDate) {
            if (!isWithinInterval(txDate, { start: startDate, end: endDate })) return false;
          } else if (startDate && txDate < startDate) {
            return false;
          } else if (endDate && txDate > endDate) {
            return false;
          }
        } catch {
          return false;
        }
      }
      return true;
    });

    const totals = computeTotals(matched); // transfers are not income or expenses

    return {
      matchingTransactions: matched,
      periodLabel: pLabel,
      dateRangeDescription: rangeDesc,
      fileSlug: slug,
      totalExpenses: totals.expense,
      totalIncome: totals.income,
    };
  }, [transactions, selectedPeriod, customStart, customEnd, selectedType, selectedAccount]);

  const handleDownload = () => {
    setIsExporting(true);

    try {
      const csv = exportTransactionsAsCSV(matchingTransactions, {
        categories,
        paymentMethods,
        accounts,
        budgets: overallBudget ? [...budgets, overallBudget] : budgets,
        accountBalances,
        totalBalance,
        periodName: periodLabel,
        dateRangeDescription,
        currencySymbol: settings.currency.symbol,
      });

      // Prepend UTF-8 BOM (\uFEFF) for Microsoft Excel and Google Sheets INR currency support
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `trackwise_transactions_${fileSlug}_${format(new Date(), 'yyyy-MM-dd')}.csv`;
      a.click();
      URL.revokeObjectURL(url);

      setTimeout(() => {
        setIsExporting(false);
        onClose();
      }, 350);
    } catch (err) {
      console.error('Failed to export CSV', err);
      setIsExporting(false);
    }
  };

  const handlePrint = () => {
    // The page must exist before the print window opens. It stays until this dialog closes, because
    // some phones return from print() before they have drawn it.
    flushSync(() => setSheet(buildMonthlySummary(summaryMonth, today, { transactions, accounts, categories })));
    const title = document.title;
    document.title = `TrackWise summary ${summaryMonth}`; // suggested as the PDF's file name
    window.print();
    document.title = title;
  };

  if (!isOpen) return null;

  const PERIOD_OPTIONS: { id: DateRangePreset; label: string; desc: string }[] = [
    { id: 'this_month', label: 'This Month', desc: 'Current month transactions' },
    { id: 'last_month', label: 'Last Month', desc: 'Previous calendar month' },
    { id: 'last_30_days', label: 'Last 30 Days', desc: 'Recent 30 days rolling window' },
    { id: 'this_year', label: 'This Year', desc: 'January to present year' },
    { id: 'all', label: 'All Time', desc: 'Complete historical database' },
    { id: 'custom', label: 'Custom Range', desc: 'Choose exact start & end dates' },
  ];

  return (
    <div className="!m-0 fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 animate-scrim">
      <div role="dialog" aria-modal="true" aria-labelledby="exportModal-title" className="animate-sheet bg-surface rounded-t-3xl sm:rounded-2xl shadow-overlay max-w-lg w-full max-h-[92dvh] sm:max-h-[88vh] flex flex-col overflow-hidden border border-line pb-safe sm:pb-0">
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-line">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-accent-soft text-accent-text rounded-xl">
              <FileSpreadsheet size={18} className="sm:w-5 sm:h-5" />
            </div>
            <div>
              <h2 id="exportModal-title" className="text-base sm:text-lg font-semibold text-fg">Export Financial Data</h2>
              <p className="text-xs text-fg-subtle">
                {mode === 'csv'
                  ? 'Ledger, expenses by account with totals, budgets and account balances'
                  : 'One page with totals, categories and account balances'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="icon-btn"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5 flex-1">
          <div role="group" aria-label="Format" className="grid grid-cols-2 gap-1 p-1 rounded-full bg-strong/60">
            {([['csv', 'Spreadsheet (CSV)'], ['summary', 'Summary (PDF)']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMode(id)}
                aria-pressed={mode === id}
                className={`min-h-[40px] px-2 rounded-full text-xs font-semibold transition-colors ${
                  mode === id ? 'bg-hero text-hero-fg' : 'text-fg-muted hover:text-fg'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === 'summary' ? (
            <div className="space-y-2">
              <label htmlFor="summary-month" className="text-xs font-semibold text-fg flex items-center gap-1.5">
                <Calendar size={14} className="text-accent-text" />
                Month
              </label>
              <select
                id="summary-month"
                value={summaryMonth}
                onChange={(e) => setSummaryMonth(e.target.value)}
                className={FIELD_CLASS}
              >
                {months.map((m) => (
                  <option key={m} value={m}>{format(parseISO(`${m}-01`), 'MMMM yyyy')}</option>
                ))}
              </select>
              <p className="text-xs text-fg-muted">
                Your print window opens next. To keep a file, choose "Save as PDF" as the printer. The page shows real
                amounts even while amounts are hidden in the app.
              </p>
            </div>
          ) : (
          <>
          {/* Period Selection */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-fg flex items-center gap-1.5">
              <Calendar size={14} className="text-accent-text" />
              Select Period
            </label>
            <div className="grid grid-cols-2 gap-2">
              {PERIOD_OPTIONS.map((opt) => {
                const isSelected = selectedPeriod === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedPeriod(opt.id)}
                    className={`p-3 rounded-xl border text-left transition-colors flex flex-col justify-between ${
                      isSelected
                        ? 'border-accent bg-accent-soft text-accent-text ring-2 ring-accent/20'
                        : 'border-line bg-surface hover:bg-muted text-fg'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span className="text-xs font-semibold">{opt.label}</span>
                      {isSelected && <Check size={14} className="text-accent-text" />}
                    </div>
                    <span className="text-xs text-fg-subtle leading-tight">{opt.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Date Pickers if custom selected */}
          {selectedPeriod === 'custom' && (
            <div className="p-3.5 bg-muted border border-line rounded-xl space-y-2.5 animate-fade-in">
              <span className="text-xs font-semibold text-fg">Custom Date Range</span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-fg-muted mb-1 block">Start Date</label>
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-fg-muted mb-1 block">End Date</label>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Account Filter */}
          <div className="space-y-2">
            <label htmlFor="export-account" className="text-xs font-semibold text-fg flex items-center gap-1.5">
              <Landmark size={14} className="text-accent-text" />
              Account
            </label>
            <select
              id="export-account"
              value={selectedAccount}
              onChange={(e) => setSelectedAccount(e.target.value)}
              className={FIELD_CLASS}
            >
              <option value="all">All Accounts</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}{a.isArchived ? ' (archived)' : ''}</option>
              ))}
            </select>
          </div>

          {/* Transaction Type Filter */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-fg flex items-center gap-1.5">
              <Layers size={14} className="text-accent-text" />
              Transaction Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'all', label: 'All' },
                { id: 'expense', label: 'Expenses' },
                { id: 'income', label: 'Income' },
                { id: 'transfer', label: 'Transfers' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedType(t.id as FilterState['type'])}
                  className={`py-2 px-3 rounded-xl border text-xs font-medium transition-colors ${
                    selectedType === t.id
                      ? 'border-accent bg-accent-soft text-accent-text font-semibold'
                      : 'border-line bg-surface hover:bg-muted text-fg-muted'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Summary Preview Box */}
          <div className="p-4 bg-muted border border-line rounded-xl space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-fg-muted">Period:</span>
              <span className="font-semibold text-fg">{periodLabel}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-fg-muted">Date Range:</span>
              <span className="text-fg-muted font-mono text-xs">{dateRangeDescription}</span>
            </div>
            <div className="pt-2 border-t border-line flex items-center justify-between">
              <div>
                <span className="text-xs text-fg-muted block">Records to Export:</span>
                <span className="text-base font-semibold text-accent-text">
                  {matchingTransactions.length} transaction{matchingTransactions.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="text-right text-xs space-y-0.5">
                {(selectedType === 'all' || selectedType === 'expense') && (
                  <div className="text-fg-muted">
                    Spent: <span className="font-semibold text-expense-text">{formatCurrency(totalExpenses, settings.currency)}</span>
                  </div>
                )}
                {(selectedType === 'all' || selectedType === 'income') && (
                  <div className="text-fg-muted">
                    Income: <span className="font-semibold text-income-text">{formatCurrency(totalIncome, settings.currency)}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
          </>
          )}
        </div>
        {sheet && <MonthlySummarySheet summary={sheet} currency={settings.currency} />}

        {/* Footer */}
        <div className="px-6 py-4 bg-muted border-t border-line flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="btn text-fg-muted hover:text-fg hover:bg-muted"
          >
            Cancel
          </button>

          {mode === 'summary' ? (
            <button type="button" onClick={handlePrint} className="btn btn-primary">
              <Printer size={15} aria-hidden="true" />
              <span>Print or Save PDF</span>
            </button>
          ) : (
          <button
            type="button"
            onClick={handleDownload}
            disabled={matchingTransactions.length === 0 || isExporting}
            className={`px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 text-white transition-colors ${
              matchingTransactions.length === 0 || isExporting
                ? 'bg-strong cursor-not-allowed text-fg-muted'
                : 'bg-accent hover:bg-accent-hover'
            }`}
          >
            <Download size={15} />
            <span>{isExporting ? 'Preparing CSV...' : `Export ${matchingTransactions.length} Transaction(s)`}</span>
          </button>
          )}
        </div>
      </div>
    </div>
  );
};

