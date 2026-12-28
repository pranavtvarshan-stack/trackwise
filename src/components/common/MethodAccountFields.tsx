import React from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { accountForMethod, isCashMethod, isUsableAccount, methodFitsAccount } from '../../utils/accounts';
import { AccountSelect } from './AccountSelect';
import { LABEL_CLASS } from './formStyles';
import { PaymentMethodSelect } from './PaymentMethodSelect';

interface MethodAccountFieldsProps {
  idPrefix: string;
  paymentMethod: string;
  accountId: string;
  onChange: (paymentMethod: string, accountId: string) => void;
  /** The saved record had a pair that does not go together, and the form corrected the method. */
  wasCorrected?: boolean;
}

/** Payment method and account side by side. The method decides which accounts can be chosen. */
export const MethodAccountFields: React.FC<MethodAccountFieldsProps> = ({
  idPrefix,
  paymentMethod,
  accountId,
  onChange,
  wasCorrected = false,
}) => {
  const { accounts } = useExpense();
  const isCash = isCashMethod(paymentMethod);
  const choices = accounts.filter(
    (a) => methodFitsAccount(paymentMethod, a.type) && (isUsableAccount(a) || a.id === accountId)
  );
  // With a single cash account there is nothing to choose
  const isFixed = isCash && choices.length === 1 && choices[0].id === accountId;

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor={`${idPrefix}-method`} className={LABEL_CLASS}>Payment method</label>
          <PaymentMethodSelect
            id={`${idPrefix}-method`}
            value={paymentMethod}
            onChange={(method) => onChange(method, accountForMethod(accounts, method, accountId))}
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-account`} className={LABEL_CLASS}>Account *</label>
          <AccountSelect
            id={`${idPrefix}-account`}
            value={accountId}
            onChange={(id) => onChange(paymentMethod, id)}
            paymentMethod={paymentMethod}
            disabled={isFixed || choices.length === 0}
          />
        </div>
      </div>
      {choices.length === 0 ? (
        <p role="alert" className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
          {isCash
            ? 'You have no cash account yet. Add one on the Accounts page to record cash payments.'
            : 'You have no bank account yet. Add one on the Accounts page to record online payments.'}
        </p>
      ) : (
        wasCorrected && (
          <p role="status" className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
            This was saved with a payment method that does not go with its account. The method has been changed to
            match. Check both before you save.
          </p>
        )
      )}
    </div>
  );
};
