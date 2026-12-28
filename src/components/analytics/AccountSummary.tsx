import React, { useMemo } from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { computeAccountActivity, computeTotals, NO_ACTIVITY } from '../../utils/accounts';
import { formatCurrency } from '../../utils/formatters';
import { CARD_CLASS } from '../common/formStyles';

/** Per-account report. Transfers get their own columns so they never look like income or spending. */
export const AccountSummary: React.FC = () => {
  const { accounts, accountBalances, totalBalance, periodTransactions, filters, settings } = useExpense();
  const activity = useMemo(() => computeAccountActivity(periodTransactions), [periodTransactions]);
  const totals = useMemo(() => computeTotals(periodTransactions), [periodTransactions]);
  const money = (value: number) => formatCurrency(value, settings.currency, settings.showDecimals);
  const isAll = filters.accountId === 'all';
  const rows = accounts.filter((a) => isAll || a.id === filters.accountId);

  return (
    <div className={`${CARD_CLASS} overflow-hidden`}>
      <div className="p-5 border-b border-slate-100 dark:border-slate-800">
        <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">Account Summary</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Current balances, and what moved in the selected period. Transfers between your accounts are not income or
          expenses.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">
              <th className="py-3 px-5">Account</th>
              <th className="py-3 px-4 text-right">Income</th>
              <th className="py-3 px-4 text-right">Expenses</th>
              <th className="py-3 px-4 text-right">Transfers in</th>
              <th className="py-3 px-4 text-right">Transfers out</th>
              <th className="py-3 px-5 text-right">Balance now</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-600 dark:text-slate-300">
            {rows.map((a) => {
              const moved = activity.get(a.id) ?? NO_ACTIVITY;
              return (
                <tr key={a.id}>
                  <td className="py-3 px-5 font-bold text-slate-800 dark:text-slate-200">
                    {a.name}
                    {a.isArchived && <span className="font-medium text-slate-400"> (archived)</span>}
                  </td>
                  <td className="py-3 px-4 text-right">{money(moved.income)}</td>
                  <td className="py-3 px-4 text-right">{money(moved.expense)}</td>
                  <td className="py-3 px-4 text-right">{money(moved.transferIn)}</td>
                  <td className="py-3 px-4 text-right">{money(moved.transferOut)}</td>
                  <td className="py-3 px-5 text-right font-bold text-slate-900 dark:text-white">
                    {money(accountBalances.get(a.id) ?? 0)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {isAll && (
            <tfoot>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white">
                <td className="py-3 px-5">All accounts</td>
                <td className="py-3 px-4 text-right">{money(totals.income)}</td>
                <td className="py-3 px-4 text-right">{money(totals.expense)}</td>
                <td className="py-3 px-4 text-right font-medium text-slate-400" colSpan={2}>not counted</td>
                <td className="py-3 px-5 text-right">{money(totalBalance)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
