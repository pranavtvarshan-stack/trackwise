import React from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { AccountType } from '../../types';
import { isCashMethod, isUsableAccount, methodFitsAccount } from '../../utils/accounts';
import { paymentMethodLabel } from '../../utils/formatters';
import { FIELD_CLASS } from './formStyles';

interface PaymentMethodSelectProps {
  id?: string;
  value: string;
  onChange: (id: string) => void;
  /** Offer only the methods that go with this kind of account. */
  accountType?: AccountType;
}

export const PaymentMethodSelect: React.FC<PaymentMethodSelectProps> = ({ id, value, onChange, accountType }) => {
  const { accounts, paymentMethods } = useExpense();
  const ids = paymentMethods.map((p) => p.id);
  // Methods can be deleted in Settings. Every usable account must still have one that fits it.
  for (const builtIn of ['UPI', 'Cash']) {
    const isCovered = ids.some((m) => isCashMethod(m) === isCashMethod(builtIn));
    if (!isCovered && accounts.some((a) => isUsableAccount(a) && methodFitsAccount(builtIn, a.type))) ids.push(builtIn);
  }
  // Keep showing a method that has since been deleted
  if (!ids.includes(value)) ids.unshift(value);

  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${FIELD_CLASS} cursor-pointer`}>
      {ids
        .filter((m) => m === value || !accountType || methodFitsAccount(m, accountType))
        .map((m) => (
          <option key={m} value={m}>
            {paymentMethodLabel(m, paymentMethods)}
          </option>
        ))}
    </select>
  );
};
