import React from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { AccountType } from '../../types';
import { paymentMethodLabel } from '../../utils/formatters';
import { FIELD_CLASS } from './formStyles';

/** The payment method that usually goes with an account. */
export const defaultPaymentMethodFor = (type?: AccountType): string => (type === 'cash' ? 'Cash' : 'UPI');

interface PaymentMethodSelectProps {
  id?: string;
  value: string;
  onChange: (id: string) => void;
}

export const PaymentMethodSelect: React.FC<PaymentMethodSelectProps> = ({ id, value, onChange }) => {
  const { paymentMethods } = useExpense();
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${FIELD_CLASS} cursor-pointer`}>
      {/* Keep showing a method that has since been deleted */}
      {!paymentMethods.some((p) => p.id === value) && (
        <option value={value}>{paymentMethodLabel(value, paymentMethods)}</option>
      )}
      {paymentMethods.map((p) => (
        <option key={p.id} value={p.id}>
          {p.label}
        </option>
      ))}
    </select>
  );
};
