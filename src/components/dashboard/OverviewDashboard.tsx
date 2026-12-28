import React, { useMemo, useState, useRef, useEffect } from 'react';
import { 
  ArrowUpRight, 
  ArrowDownRight, 
  Wallet, 
  TrendingUp, 
  PiggyBank, 
  Calendar,
  AlertTriangle,
  ChevronRight,
  ReceiptText,
  X,
  Plus
} from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { formatCurrency, formatDateDisplay, formatPercentage, roundMoney } from '../../utils/formatters';
import { DateRangePreset, Transaction } from '../../types';
import { AccountFilter } from '../common/AccountFilter';
import { CategoryIcon } from '../common/CategoryIcon';
import { useTransactionDisplay } from '../common/useTransactionDisplay';
import { computeAccountActivity } from '../../utils/accounts';
import { categoryShares, inCategory, ownAmount, spendByCategory } from '../../utils/shares';
import { monthBudget, monthSpending } from '../../utils/budgets';
import { goalFlow } from '../../utils/goals';
import { TransactionDraft } from '../../utils/duplicate';
import { BorrowedMoney } from '../common/BorrowedMoney';
import { CardBillAlerts } from '../common/CardBillAlerts';
import { BillAlerts } from '../common/BillAlerts';
import { PendingSettlements } from '../common/PendingSettlements';
import { AccountStrip } from './AccountStrip';
import { BalanceTrend } from './BalanceTrend';
import { MonthComparison } from './MonthComparison';
import { SpendHero } from './SpendHero';
import { StatCard } from './StatCard';
import { EmptyState } from '../common/EmptyState';
import { ProgressBar } from '../common/ProgressBar';
import { animateCharts, AXIS_PROPS, CHART_COLORS, formatAxisAmount, GRID_PROPS, TOOLTIP_PROPS } from '../common/chartTheme';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  PieChart, 
  Pie, 
  Cell,
  CartesianGrid
} from 'recharts';
import { format, parseISO } from 'date-fns';

interface OverviewDashboardProps {
  onOpenAddModal: () => void;
  onNavigateToTab: (tab: string) => void;
  onEditTransaction: (tx: Transaction) => void;
  /** Opens the form for a new transaction with these values filled in. */
  onOpenDraft: (draft: TransactionDraft) => void;
}

const DATE_RANGE_OPTIONS: { id: DateRangePreset; label: string }[] = [
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'this_year', label: 'This Year' },
  { id: 'all', label: 'All Time' },
];

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  onOpenAddModal,
  onNavigateToTab,
  onEditTransaction,
  onOpenDraft,
}) => {
  const { 
    filteredTransactions, 
    transactions,
    categories, 
    budgets, 
    overallBudget,
    settings, 
    filters, 
    setFilters,
    totalIncome, 
    totalExpenses, 
    netSavings, 
    savingsRate,
    topSpendingCategory,
    accounts,
    accountBalances,
    totalBalance,
    accountTransactions,
    goalFunds,
    reserved
  } = useExpense();
  const display = useTransactionDisplay();
  const balance = filters.accountId === 'all' ? totalBalance : accountBalances.get(filters.accountId) ?? 0;

  // Only for all accounts, because one account's income and spending say little about its savings
  const { added: intoGoals, paid: paidByGoals } =
    filters.accountId === 'all' ? goalFlow(goalFunds, filteredTransactions) : { added: 0, paid: 0 };
  // Paying from a goal is spending, but it leaves the regular money alone
  const leftOver = roundMoney(netSavings - intoGoals + paidByGoals);
  const kept = filters.accountId === 'all' ? [...reserved.values()].reduce((sum, n) => sum + n, 0) : reserved.get(filters.accountId) ?? 0;

  // Category map
  const categoryMap = useMemo(() => {
    return new Map(categories.map((c) => [c.id, c]));
  }, [categories]);

  // Chart Data: Category Breakdown for Expenses
  const categoryChartData = useMemo(() => {
    return [...spendByCategory(filteredTransactions)]
      .map(([catId, amount]) => {
        const cat = categoryMap.get(catId);
        return {
          name: cat ? cat.name : 'Other',
          value: Math.round(amount * 100) / 100,
          color: cat ? cat.color : '#94a3b8',
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [filteredTransactions, categoryMap]);

  // Chart Data: Monthly Cashflow Trend (past 6 months, for the selected account)
  const cashflowTrendData = useMemo(() => {
    const monthMap: Record<string, { month: string; income: number; expense: number; rawDate: string }> = {};

    accountTransactions.forEach((tx) => {
      if (tx.type === 'transfer') return;
      try {
        const d = parseISO(tx.date);
        const key = format(d, 'yyyy-MM');
        const monthLabel = format(d, 'MMM yy');

        if (!monthMap[key]) {
          monthMap[key] = { month: monthLabel, income: 0, expense: 0, rawDate: key };
        }

        if (tx.type === 'income') {
          monthMap[key].income += ownAmount(tx);
        } else if (tx.type === 'expense') {
          monthMap[key].expense += ownAmount(tx);
        }
      } catch {
        // ignore invalid dates
      }
    });

    const sortedMonths = Object.values(monthMap)
      .sort((a, b) => a.rawDate.localeCompare(b.rawDate))
      .slice(-6);

    return sortedMonths.length > 0
      ? sortedMonths
      : [{ month: format(new Date(), 'MMM yy'), income: 0, expense: 0, rawDate: '' }];
  }, [accountTransactions]);

  // Compute spend for current month budgets
  const budgetStatusList = useMemo(() => {
    const now = new Date();
    const currentMonthKey = format(now, 'yyyy-MM');
    const monthlyCategorySpends = spendByCategory(transactions.filter((tx) => tx.date.startsWith(currentMonthKey)));

    return budgets.map((b) => {
      const category = categoryMap.get(b.categoryId);
      const spent = monthlyCategorySpends.get(b.categoryId) ?? 0;
      const percentage = Math.round((spent / b.monthlyLimit) * 100);
      const isOver = spent >= b.monthlyLimit;
      const isWarning = spent >= (b.monthlyLimit * b.alertThresholdPercentage) / 100;

      return {
        ...b,
        category,
        spent,
        percentage,
        isOver,
        isWarning,
      };
    });
  }, [budgets, transactions, categoryMap]);

  const budgetTotals = useMemo(
    () => monthBudget(budgets, overallBudget, monthSpending(transactions, format(new Date(), 'yyyy-MM'))),
    [budgets, overallBudget, transactions]
  );

  // Over-budget alerts
  const overBudgets = budgetStatusList.filter((b) => b.isOver);
  const warningBudgets = budgetStatusList.filter((b) => b.isWarning && !b.isOver);

  // Expansion and Drill-down State
  const [expandedCard, setExpandedCard] = useState<'savings' | 'income' | 'expense' | 'category' | null>(null);
  const expandedPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (expandedCard && expandedPanelRef.current) {
      expandedPanelRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [expandedCard]);

  // Derived filtered transaction sets for expansions
  const incomeTransactions = useMemo(() => {
    return filteredTransactions.filter((tx) => tx.type === 'income' && !tx.settles && !tx.loan);
  }, [filteredTransactions]);

  const expenseTransactions = useMemo(() => {
    return filteredTransactions.filter((tx) => tx.type === 'expense' && !tx.loan);
  }, [filteredTransactions]);

  const topCategoryTransactions = useMemo(() => {
    if (!topSpendingCategory.category) return [];
    return filteredTransactions.filter(
      (tx) => tx.type === 'expense' && inCategory(tx, topSpendingCategory.category!.id)
    );
  }, [filteredTransactions, topSpendingCategory]);

  const topCategoryPercentage = totalExpenses > 0
    ? Math.round((topSpendingCategory.amount / totalExpenses) * 100)
    : 0;

  const topCategoryBudget = useMemo(() => {
    if (!topSpendingCategory.category) return null;
    return budgetStatusList.find((b) => b.categoryId === topSpendingCategory.category?.id);
  }, [budgetStatusList, topSpendingCategory]);

  // Spending split by account for the active period
  const expensesByAccount = useMemo(() => {
    const activity = computeAccountActivity(expenseTransactions);
    return accounts.flatMap((a) => {
      const spent = activity.get(a.id)?.expense ?? 0;
      return spent > 0 ? [{ id: a.id, name: a.name, spent }] : [];
    });
  }, [expenseTransactions, accounts]);

  const incomeByCategory = useMemo(() => {
    const map: Record<string, { categoryName: string; amount: number; color: string }> = {};
    incomeTransactions.forEach((tx) => {
      categoryShares(tx).forEach(({ categoryId, amount }) => {
        const cat = categoryMap.get(categoryId);
        const catId = categoryId || 'other';
        if (!map[catId]) {
          map[catId] = {
            categoryName: cat?.name || 'Income',
            amount: 0,
            color: cat?.color || '#10b981',
          };
        }
        map[catId].amount += amount;
      });
    });
    return Object.values(map);
  }, [incomeTransactions, categoryMap]);

  // Reusable transaction row renderer for expanded lists
  const renderTransactionRow = (tx: Transaction) => {
    const view = display(tx);
    return (
      <button
        type="button"
        key={tx.id}
        onClick={() => onEditTransaction(tx)}
        className="w-full py-3 px-2 flex items-center justify-between gap-3 text-left hover:bg-muted transition-colors"
        title="Click to view/edit details"
      >
        <span className="flex items-center gap-3 min-w-0">
          <span
            className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: `${view.color}20`, color: view.color }}
          >
            <CategoryIcon name={view.icon} size={18} />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-fg truncate">{tx.title}</span>
            <span className="block text-xs text-fg-subtle truncate">
              {view.categoryName}
              {' • '}
              {formatDateDisplay(tx.date)}
              {' • '}
              {view.accountLabel}
            </span>
          </span>
        </span>
        <span className={`flex-shrink-0 text-sm font-semibold ${view.amountClass}`}>{view.amountText}</span>
      </button>
    );
  };

  return (
    <div className="space-y-6">
      {/* Account and period */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <AccountFilter className="sm:max-w-[220px]" />
        <div role="group" aria-label="Period" className="flex items-center gap-1 p-1 rounded-full bg-strong/60 overflow-x-auto no-scrollbar">
          {DATE_RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              onClick={() => setFilters((prev) => ({ ...prev, dateRange: opt.id }))}
              aria-pressed={filters.dateRange === opt.id}
              className={`flex-1 min-h-[36px] px-4 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
                filters.dateRange === opt.id ? 'bg-hero text-hero-fg' : 'text-fg-muted hover:text-fg'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Spending first, then the other figures. Each block opens its details. */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <SpendHero
          periodLabel={DATE_RANGE_OPTIONS.find((o) => o.id === filters.dateRange)?.label ?? 'Custom Range'}
          spent={totalExpenses}
          count={expenseTransactions.length}
          budget={budgetTotals}
          isExpanded={expandedCard === 'expense'}
          onToggle={() => setExpandedCard((prev) => (prev === 'expense' ? null : 'expense'))}
        />


        <StatCard
          label="Total Income"
          value={formatCurrency(totalIncome, settings.currency, settings.showDecimals)}
          valueClass="text-income-text"
          icon={ArrowUpRight}
          tile="bg-tile-mint"
          isExpanded={expandedCard === 'income'}
          onToggle={() => setExpandedCard((prev) => (prev === 'income' ? null : 'income'))}
        >
          {incomeTransactions.length} source(s)
        </StatCard>

        <StatCard
          label="Net Savings"
          value={formatCurrency(netSavings, settings.currency, settings.showDecimals)}
          valueClass={netSavings >= 0 ? 'text-fg' : 'text-expense-text'}
          icon={Wallet}
          tile="bg-tile-sky"
          isExpanded={expandedCard === 'savings'}
          onToggle={() => setExpandedCard((prev) => (prev === 'savings' ? null : 'savings'))}
        >
          <span className="block truncate">
            Savings Rate:{' '}
            <span className={`font-semibold ${savingsRate >= 20 ? 'text-income-text' : 'text-warn-text'}`}>
              {formatPercentage(savingsRate)}
            </span>
          </span>
          <span className="block truncate">
            {filters.accountId === 'all' ? 'Total Balance' : 'Account Balance'}{' '}
            <span className={`font-semibold ${balance < 0 ? 'text-expense-text' : 'text-fg'}`}>
              {formatCurrency(balance, settings.currency, settings.showDecimals)}
            </span>
          </span>
          {(intoGoals !== 0 || paidByGoals !== 0) && (
            <span className="block mt-1 pt-1 border-t border-fg/10">
              {intoGoals !== 0 && (
                <span className="block truncate">
                  {intoGoals > 0 ? 'Put into goals' : 'Taken from goals'}{' '}
                  <span className="font-semibold text-fg">{formatCurrency(Math.abs(intoGoals), settings.currency, settings.showDecimals)}</span>
                </span>
              )}
              {paidByGoals > 0 && (
                <span className="block truncate">
                  Paid from goals{' '}
                  <span className="font-semibold text-fg">{formatCurrency(paidByGoals, settings.currency, settings.showDecimals)}</span>
                </span>
              )}
              <span className="block truncate">
                Left over{' '}
                <span className={`font-semibold ${leftOver < 0 ? 'text-expense-text' : 'text-fg'}`}>
                  {formatCurrency(leftOver, settings.currency, settings.showDecimals)}
                </span>
              </span>
            </span>
          )}
          {kept > 0 && (
            <span className="block truncate">
              Free to spend{' '}
              <span className={`font-semibold ${balance < kept ? 'text-expense-text' : 'text-fg'}`}>
                {formatCurrency(balance - kept, settings.currency, settings.showDecimals)}
              </span>
            </span>
          )}
        </StatCard>

        <StatCard
          label="Top Category"
          value={topSpendingCategory.category ? topSpendingCategory.category.name : 'None'}
          icon={TrendingUp}
          tile="bg-tile-butter"
          className="col-span-2"
          isExpanded={expandedCard === 'category'}
          onToggle={() => setExpandedCard((prev) => (prev === 'category' ? null : 'category'))}
        >
          {topSpendingCategory.amount > 0
            ? formatCurrency(topSpendingCategory.amount, settings.currency, settings.showDecimals)
            : 'No expense data'}
        </StatCard>
      </div>

      {/* Expandable Details Drawer */}
      {expandedCard && (
        <div
          ref={expandedPanelRef}
          className="card w-full p-4 sm:p-6 animate-fade-in"
        >
          {/* Card 1: Net Savings */}
          {expandedCard === 'savings' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-line">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-accent-soft text-accent-text border border-accent-line">
                    <Wallet size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-semibold text-fg">
                      Period Activity ({filteredTransactions.length})
                    </h3>
                    <p className="text-xs text-fg-subtle">
                      Everything that makes up your net savings. Transfers are shown but not counted.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setExpandedCard(null)}
                  className="icon-btn"
                  title="Close breakdown"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Transactions List */}
              <div className="max-h-72 overflow-y-auto space-y-1 divide-y divide-line pr-1">
                {filteredTransactions.length === 0 ? (
                  <div className="py-8 text-center text-fg-subtle text-xs">
                    No transactions found for this period.
                  </div>
                ) : (
                  filteredTransactions.map((tx) => renderTransactionRow(tx))
                )}
              </div>
            </div>
          )}

          {/* Card 2: Total Income */}
          {expandedCard === 'income' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-line">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-income-soft text-income-text border border-income-line">
                    <ArrowUpRight size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-semibold text-fg">
                      All Income Sources ({incomeTransactions.length})
                    </h3>
                    <p className="text-xs text-fg-subtle">
                      Total:{' '}
                      <span className="font-semibold text-income-text">
                        {formatCurrency(totalIncome, settings.currency, settings.showDecimals)}
                      </span>{' '}
                      credited in this period
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setExpandedCard(null)}
                  className="icon-btn"
                  title="Close breakdown"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Income Categories Chips */}
              {incomeByCategory.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
                  {incomeByCategory.map((cat, idx) => (
                    <div
                      key={idx}
                      className="px-2.5 py-1 rounded-xl bg-muted text-xs font-semibold text-fg flex items-center gap-1.5 whitespace-nowrap border border-line"
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cat.color }} />
                      <span>{cat.categoryName}:</span>
                      <span className="text-income-text font-semibold">
                        {formatCurrency(cat.amount, settings.currency, false)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Transactions List */}
              <div className="max-h-72 overflow-y-auto space-y-1 divide-y divide-line pr-1">
                {incomeTransactions.length === 0 ? (
                  <div className="py-8 text-center text-fg-subtle text-xs">
                    <p>No income transactions recorded for this period.</p>
                    <button
                      onClick={onOpenAddModal}
                      className="mt-2.5 px-3.5 py-1.5 bg-income hover:bg-income-hover text-white rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-1"
                    >
                      <Plus size={14} />
                      <span>Add Income</span>
                    </button>
                  </div>
                ) : (
                  incomeTransactions.map((tx) => renderTransactionRow(tx))
                )}
              </div>
            </div>
          )}

          {/* Card 3: Total Expenses */}
          {expandedCard === 'expense' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-line">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-expense-soft text-expense-text border border-expense-line">
                    <ArrowDownRight size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-semibold text-fg">
                      All Expense Transactions ({expenseTransactions.length})
                    </h3>
                    <p className="text-xs text-fg-subtle">
                      Total:{' '}
                      <span className="font-semibold text-expense-text">
                        {formatCurrency(totalExpenses, settings.currency, settings.showDecimals)}
                      </span>{' '}
                      spent in this period
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setExpandedCard(null)}
                  className="icon-btn"
                  title="Close breakdown"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Spending by account */}
              {expensesByAccount.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
                  {expensesByAccount.map((a) => (
                    <div
                      key={a.id}
                      className="px-2.5 py-1 rounded-xl bg-muted text-xs font-semibold text-fg border border-line whitespace-nowrap"
                    >
                      {a.name}:{' '}
                      <span className="font-semibold text-expense-text">
                        {formatCurrency(a.spent, settings.currency, settings.showDecimals)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Transactions List */}
              <div className="max-h-72 overflow-y-auto space-y-1 divide-y divide-line pr-1">
                {expenseTransactions.length === 0 ? (
                  <div className="py-8 text-center text-fg-subtle text-xs">
                    <p>No expense transactions recorded for this period.</p>
                    <button
                      onClick={onOpenAddModal}
                      className="btn bg-expense hover:bg-expense-hover text-white mt-2.5"
                    >
                      <Plus size={14} />
                      <span>Add Expense</span>
                    </button>
                  </div>
                ) : (
                  expenseTransactions.map((tx) => renderTransactionRow(tx))
                )}
              </div>
            </div>
          )}

          {/* Card 4: Top Category */}
          {expandedCard === 'category' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-line">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-accent-soft text-accent-text border border-accent-line">
                    <TrendingUp size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-semibold text-fg">
                      {topSpendingCategory.category
                        ? `${topSpendingCategory.category.name} Expenses`
                        : 'Top Category Expenses'}{' '}
                      ({topCategoryTransactions.length})
                    </h3>
                    <p className="text-xs text-fg-subtle">
                      Total:{' '}
                      <span className="font-semibold text-accent-text">
                        {formatCurrency(topSpendingCategory.amount, settings.currency, settings.showDecimals)}
                      </span>{' '}
                      • {topCategoryPercentage}% of total period spending
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setExpandedCard(null)}
                  className="icon-btn"
                  title="Close breakdown"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Budget Progress if exists */}
              {topCategoryBudget && (
                <div className="p-3 bg-muted rounded-xl border border-line">
                  <div className="flex justify-between items-center text-xs mb-1.5">
                    <span className="font-semibold text-fg">
                      Monthly Budget Utilization
                    </span>
                    <span className="text-fg-muted font-semibold">
                      {formatCurrency(topCategoryBudget.spent, settings.currency, false)} /{' '}
                      {formatCurrency(topCategoryBudget.monthlyLimit, settings.currency, false)} (
                      {topCategoryBudget.percentage}%)
                    </span>
                  </div>
                  <ProgressBar
                    percentage={topCategoryBudget.percentage}
                    label="Monthly budget used"
                    tone={topCategoryBudget.isOver ? 'expense' : topCategoryBudget.isWarning ? 'warn' : 'income'}
                  />
                </div>
              )}

              {/* Transactions List */}
              <div className="max-h-72 overflow-y-auto space-y-1 divide-y divide-line pr-1">
                {topCategoryTransactions.length === 0 ? (
                  <div className="py-8 text-center text-fg-subtle text-xs">
                    No transactions found for this category in this period.
                  </div>
                ) : (
                  topCategoryTransactions.map((tx) => renderTransactionRow(tx))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Over-budget Banner Alert if any */}
      {overBudgets.length > 0 && (
        <div role="status"
          className="p-4 bg-expense-soft border border-expense-line rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in">
          <div className="flex items-center gap-3">
            <div className="text-expense-text flex-shrink-0">
              <AlertTriangle size={18} />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-expense-text">
                Budget Exceeded in {overBudgets.length} Categor{overBudgets.length > 1 ? 'ies' : 'y'}!
              </h4>
              <p className="text-xs text-expense-text">
                {overBudgets.map((b) => b.category?.name).join(', ')} exceeded monthly spending limits.
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigateToTab('budgets')}
            className="btn bg-expense hover:bg-expense-hover text-white self-start sm:self-auto"
          >
            Manage Budgets
          </button>
        </div>
      )}

      <CardBillAlerts onOpenDraft={onOpenDraft} />
      <BillAlerts onOpenDraft={onOpenDraft} />

      <AccountStrip onManageAccounts={() => onNavigateToTab('accounts')} />

      <BorrowedMoney />
      <PendingSettlements />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <BalanceTrend />
        <MonthComparison />
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Monthly Cashflow Trend (Income vs Expense) */}
        <div className="card lg:col-span-2 p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-fg tracking-tight">Cash Flow History</h3>
              <p className="text-xs text-fg-subtle font-medium">Monthly Income vs. Spending balance</p>
            </div>
            <div className="flex items-center gap-3 sm:gap-4 text-xs font-semibold">
              <div className="flex items-center gap-1.5 text-fg-muted font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-income-vivid inline-block"></span>
                <span>Income</span>
              </div>
              <div className="flex items-center gap-1.5 text-fg-muted font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-expense-vivid inline-block"></span>
                <span>Expense</span>
              </div>
            </div>
          </div>
          <div className="h-56 sm:h-64 lg:h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cashflowTrendData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid {...GRID_PROPS} />
                <XAxis dataKey="month" {...AXIS_PROPS} />
                <YAxis {...AXIS_PROPS} width={48} tickFormatter={(value: number) => formatAxisAmount(value, settings.currency.code)} />
                <Tooltip {...TOOLTIP_PROPS} formatter={(val: number) => formatCurrency(val, settings.currency, settings.showDecimals)} />
                <Bar dataKey="income" name="Income" fill={CHART_COLORS.income} isAnimationActive={animateCharts()} radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar dataKey="expense" name="Expense" fill={CHART_COLORS.expense} isAnimationActive={animateCharts()} radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Expense Category Breakdown Donut */}
        <div className="card p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-base font-semibold text-fg tracking-tight">Category Share</h3>
            <span className="text-xs font-semibold uppercase tracking-wider text-fg-subtle bg-muted px-2 py-0.5 rounded-full">Expenses</span>
          </div>
          {categoryChartData.length === 0 ? (
            <EmptyState icon={PiggyBank} title="No expenses yet" description="No expense data found for this period" />
          ) : (
            <>
              <div className="h-48 w-full relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={2}
                      stroke={CHART_COLORS.surface}
                      isAnimationActive={animateCharts()}
                    >
                      {categoryChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip {...TOOLTIP_PROPS} formatter={(val: number) => formatCurrency(val, settings.currency, settings.showDecimals)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1.5 max-h-36 overflow-y-auto pr-1 custom-scrollbar">
                {categoryChartData.slice(0, 5).map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs p-1 rounded-lg hover:bg-muted transition-colors">
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="text-fg truncate font-semibold">{item.name}</span>
                    </div>
                    <span className="text-fg font-semibold whitespace-nowrap ml-2">
                      {formatCurrency(item.value, settings.currency, false)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Two Columns: Recent Transactions & Active Budget Health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Transactions List */}
        <div className="card lg:col-span-2 p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-fg tracking-tight">Recent Transactions</h3>
              <p className="text-xs text-fg-subtle font-medium">Latest recorded activity in ledger</p>
            </div>
            <button
              onClick={() => onNavigateToTab('transactions')}
              className="min-h-[36px] text-xs font-semibold text-accent-text hover:underline flex items-center gap-1"
            >
              <span>View All</span>
              <ChevronRight size={14} />
            </button>
          </div>

          {filteredTransactions.length === 0 ? (
            <EmptyState icon={ReceiptText} title="No transactions found for this period.">
              <button onClick={onOpenAddModal} className="btn btn-primary">
                + Add your first transaction
              </button>
            </EmptyState>
          ) : (
            <div className="divide-y divide-line">
              {filteredTransactions.slice(0, 6).map(renderTransactionRow)}
            </div>
          )}
        </div>

        {/* Budget Health Overview */}
        <div className="card p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-semibold text-fg tracking-tight">Budget Progress</h3>
                <p className="text-xs text-fg-subtle font-medium">Monthly limits across all accounts</p>
              </div>
              <button
                onClick={() => onNavigateToTab('budgets')}
                className="min-h-[36px] text-xs font-semibold text-accent-text hover:underline flex items-center gap-1"
              >
                <span>Manage</span>
                <ChevronRight size={14} />
              </button>
            </div>

            {budgetStatusList.length === 0 ? (
              <div className="text-center py-8 text-fg-subtle text-xs">
                No budgets set up yet. Set monthly limits to track your habits.
              </div>
            ) : (
              <div className="space-y-4">
                {budgetStatusList.slice(0, 4).map((b) => {
                  return (
                    <div key={b.id} className="space-y-1.5">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-semibold text-fg truncate">
                          {b.category?.name || 'Budget'}
                        </span>
                        <span className="text-fg-muted font-semibold">
                          {formatCurrency(b.spent, settings.currency, false)} / {formatCurrency(b.monthlyLimit, settings.currency, false)}
                        </span>
                      </div>
                      <ProgressBar
                        percentage={b.percentage}
                        label={`${b.category?.name || 'Budget'} budget used`}
                        tone={b.isOver ? 'expense' : b.isWarning ? 'warn' : 'income'}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 mt-4 border-t border-line flex items-center justify-between text-xs text-fg-muted">
            <span>{budgetStatusList.length} total active budget limits</span>
            <span className={`font-semibold ${overBudgets.length > 0 ? 'text-expense-text' : 'text-income-text'}`}>
              {overBudgets.length > 0 ? `${overBudgets.length} exceeded` : 'All healthy'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

