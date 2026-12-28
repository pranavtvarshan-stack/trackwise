import React from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { isUsableAccount } from '../../utils/accounts';
import { FIELD_CLASS } from './formStyles';

interface AccountSelectProps {
  id?: string;
  value: string;
  onChange: (accountId: string) => void;
  /** Leave this account out, for example the other side of a transfer. */
  excludeId?: string;
}

/** Account picker for forms. Archived accounts appear only when already selected. */
export const AccountSelect: React.FC<AccountSelectProps> = ({
  id,
  value,
  onChange,
  excludeId,
}) => {
  const { accounts } = useExpense();
  const options = accounts.filter((a) => (isUsableAccount(a) || a.id === value) && a.id !== excludeId);
  return (
    <select
      id={id}
      value={options.some((a) => a.id === value) ? value : ''}
      onChange={(e) => onChange(e.target.value)}
      className={`${FIELD_CLASS} cursor-pointer`}
    >
      <option value="" disabled>
        Choose an account
      </option>
      {options.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
          {a.isArchived ? ' (archived)' : ''}
        </option>
      ))}
    </select>
  );
};
