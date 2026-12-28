import React from 'react';
import { createPortal } from 'react-dom';
import { format, parseISO } from 'date-fns';
import { Currency } from '../../types';
import { formatCurrencyExact, formatDate } from '../../utils/formatters';
import { MonthlySummary } from '../../utils/monthlySummary';

/**
 * The printed page. It sits outside the app and is invisible on screen; the print styles in index.css
 * show it and hide everything else. Amounts are never masked here, since printing is an export.
 */
export const MonthlySummarySheet: React.FC<{ summary: MonthlySummary; currency: Currency }> = ({ summary, currency }) => {
  const money = (n: number) => formatCurrencyExact(n, currency);
  const kpis = [
    ['Income', money(summary.income)],
    ['Expenses', money(summary.expense)],
    ['Net savings', money(summary.net)],
    ['Savings rate', summary.savingsRate === null ? '—' : `${summary.savingsRate}%`],
  ];
  return createPortal(
    <div className="print-sheet" aria-hidden="true">
      <header>
        <h1>{format(parseISO(`${summary.month}-01`), 'MMMM yyyy')} summary</h1>
        <p>
          TrackWise · All accounts · {summary.count} transaction{summary.count === 1 ? '' : 's'} · Printed{' '}
          {formatDate(format(new Date(), 'yyyy-MM-dd'))}
          {summary.isCurrentMonth && ' · Month in progress'}
        </p>
      </header>
      <dl>
        {kpis.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <h2>Spending by category</h2>
      {summary.categories.length === 0 ? (
        <p>No expenses this month.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Category</th><th>Share</th><th>Amount</th></tr>
          </thead>
          <tbody>
            {summary.categories.map((c) => (
              <tr key={c.id}><td>{c.name}</td><td>{c.percent}%</td><td>{money(c.amount)}</td></tr>
            ))}
            <tr className="total"><td>Total</td><td /><td>{money(summary.expense)}</td></tr>
          </tbody>
        </table>
      )}
      <h2>Account balances {summary.isCurrentMonth ? 'now' : 'at the end of the month'}</h2>
      <table>
        <thead>
          <tr><th>Account</th><th>Balance</th></tr>
        </thead>
        <tbody>
          {summary.accounts.map((a) => (
            <tr key={a.id}><td>{a.name}</td><td>{money(a.balance)}</td></tr>
          ))}
          <tr className="total"><td>Total</td><td>{money(summary.totalBalance)}</td></tr>
        </tbody>
      </table>
      <p>Income and expenses leave out transfers between your accounts and anything others owe you.</p>
    </div>,
    document.body
  );
};
