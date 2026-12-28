import React from 'react';
import { useExpense } from '../../context/ExpenseContext';

interface AccountFilterProps {
  className?: string;
}

/** Chooses which account the Dashboard, Transactions and Reports show. The choice is shared by all three. */
export const AccountFilter: React.FC<AccountFilterProps> = ({ className = '' }) => {
  const { accounts, filters, setFilters } = useExpense();
  return (
    <select
      aria-label="Account"
      value={filters.accountId}
      onChange={(e) => setFilters((prev) => ({ ...prev, accountId: e.target.value }))}
      className={`p-2 bg-indigo-50/70 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/80 rounded-xl text-xs font-bold text-indigo-900 dark:text-indigo-300 outline-none focus:ring-2 focus:ring-indigo-500/30 ${className}`}
    >
      <option value="all">All Accounts</option>
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
          {a.isArchived ? ' (archived)' : ''}
        </option>
      ))}
    </select>
  );
};
