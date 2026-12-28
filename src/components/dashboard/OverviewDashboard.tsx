import React, { useMemo, useState, useRef, useEffect } from 'react';
import { 
  ArrowUpRight, 
  ArrowDownRight, 
  Wallet, 
  TrendingUp, 
  AlertTriangle,
  ChartPie,
  ChevronRight,
  ReceiptText,
  X,
  Plus
} from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { formatCurrency, formatDateDisplay, formatPercentage, roundMoney } from '../../utils/formatters';
import { Transaction } from '../../types';
import { CategoryIcon } from '../common/CategoryIcon';
import { useTransactionDisplay } from '../common/useTransactionDisplay';
import { computeAccountActivity } from '../../utils/accounts';
import { categoryShares, inCategory, spendByCategory } from '../../utils/shares';
import { monthBudget, monthSpending } from '../../utils/budgets';
import { goalFlow } from '../../utils/goals';
import { monthEnd, monthOfPeriod, periodLabel } from '../../utils/period';
import { TransactionDraft } from '../../utils/duplicate';
import { CardBillAlerts } from '../common/CardBillAlerts';
import { BackupReminder } from '../common/BackupReminder';
import { BillAlerts } from '../common/BillAlerts';
import { PeriodBar } from '../common/PeriodBar';
import { DailySpend } from './DailySpend';
import { AccountStrip } from './AccountStrip';
import { MoneyOwed } from './MoneyOwed';
import { SpendHero } from './SpendHero';
import { StatCard } from './StatCard';
import { EmptyState } from '../common/EmptyState';
import { ProgressBar } from '../common/ProgressBar';
import { format } from 'date-fns';

interface OverviewDashboardProps {
  onOpenAddModal: () => void;
  onNavigateToTab: (tab: string) => void;
  onEditTransaction: (tx: Transaction) => void;
  /** Opens the form for a new transaction with these values filled in. */
  onOpenDraft: (draft: TransactionDraft) => void;
}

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
    totalIncome, 
    totalExpenses, 
    netSavings, 
    savingsRate,
    topSpendingCategory,
    accounts,
    accountBalances,
    totalBalance,
    goalFunds,
    reserved
  } = useExpense();
  const display = useTransactionDisplay();
  const today = format(new Date(), 'yyyy-MM-dd');
  const month = monthOfPeriod(filters, today);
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
      <PeriodBar />

      {/* Spending first, then the other figures. Each block opens its details. */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <SpendHero
          periodLabel={periodLabel(filters, today)}
          spent={totalExpenses}
          count={expenseTransactions.length}
          budget={budgetTotals}
          pastDays={month && month < today.slice(0, 7) ? Number(monthEnd(month).slice(8)) : undefined}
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

      <DailySpend key={month} month={month ?? today.slice(0, 7)} today={today} renderTransaction={renderTransactionRow} />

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
      <BackupReminder />

      <AccountStrip onManageAccounts={() => onNavigateToTab('accounts')} />

      <MoneyOwed onNavigateToTab={onNavigateToTab} />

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
                <p className="text-xs text-fg-subtle font-medium">This month, across all accounts</p>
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

      <button
        type="button"
        onClick={() => onNavigateToTab('analytics')}
        className="card w-full min-h-[56px] px-5 py-3 flex items-center gap-3 text-left hover:bg-muted transition-colors"
      >
        <ChartPie size={18} aria-hidden="true" className="flex-shrink-0 text-accent-text" />
        <span className="flex-1 text-sm font-semibold text-fg">See charts and trends in Insights</span>
        <ChevronRight size={16} aria-hidden="true" className="flex-shrink-0 text-fg-subtle" />
      </button>
    </div>
  );
};

