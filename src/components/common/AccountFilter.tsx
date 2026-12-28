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
      className={`pill-select ${filters.accountId !== 'all' ? 'pill-select-active' : ''} ${className}`}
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
