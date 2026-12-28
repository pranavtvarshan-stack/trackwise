import React from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { isUsableAccount, methodFitsAccount } from '../../utils/accounts';
import { FIELD_CLASS } from './formStyles';

interface AccountSelectProps {
  id?: string;
  value: string;
  onChange: (accountId: string) => void;
  /** Leave this account out, for example the other side of a transfer. */
  excludeId?: string;
  /** Offer only accounts that go with this payment method. */
  paymentMethod?: string;
  disabled?: boolean;
}

/** Account picker for forms. Archived accounts appear only when already selected. */
export const AccountSelect: React.FC<AccountSelectProps> = ({
  id,
  value,
  onChange,
  excludeId,
  paymentMethod,
  disabled = false,
}) => {
  const { accounts } = useExpense();
  const options = accounts.filter(
    (a) =>
      (isUsableAccount(a) || a.id === value) &&
      a.id !== excludeId &&
      (paymentMethod === undefined || methodFitsAccount(paymentMethod, a.type))
  );
  return (
    <select
      id={id}
      value={options.some((a) => a.id === value) ? value : ''}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      className={`${FIELD_CLASS} ${disabled ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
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
