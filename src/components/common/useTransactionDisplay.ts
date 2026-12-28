import { useMemo } from 'react';
import { useExpense } from '../../context/ExpenseContext';
import { Transaction } from '../../types';
import { balanceEffect } from '../../utils/accounts';
import { validSplits } from '../../utils/shares';
import { formatCurrency } from '../../utils/formatters';

export interface TransactionDisplay {
  icon: string;
  color: string;
  categoryName: string;
  /** "Savings", or "Savings → Cash" for a transfer. */
  accountLabel: string;
  amountText: string;
  amountClass: string;
}

/** How a transaction looks in a list. A transfer only gets a sign when one account is being viewed. */
export function useTransactionDisplay(): (tx: Transaction) => TransactionDisplay {
  const { accounts, categories, goals, filters, settings } = useExpense();
  return useMemo(() => {
    const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const goalNames = new Map(goals.map((g) => [g.id, g.name]));
    const nameOf = (id?: string) => (id && accountNames.get(id)) || 'Unknown account';

    return (tx) => {
      const amount = formatCurrency(tx.amount, settings.currency, settings.showDecimals);
      const goal = tx.goalId && goalNames.get(tx.goalId);
      if (tx.type === 'transfer') {
        const effect = balanceEffect(tx, filters.accountId);
        return {
          icon: goal ? 'Target' : 'ArrowLeftRight',
          color: '#64748b',
          categoryName: goal ? `Goal: ${goal}` : 'Transfer',
          accountLabel: tx.accountId === tx.transferToAccountId ? nameOf(tx.accountId) : `${nameOf(tx.accountId)} → ${nameOf(tx.transferToAccountId)}`,
          amountText: `${effect > 0 ? '+' : effect < 0 ? '-' : ''}${amount}`,
          amountClass: 'text-transfer-text',
        };
      }
      const category = categoryMap.get(tx.categoryId);
      const isIncome = tx.type === 'income';
      const parts = validSplits(tx);
      const name = `${category?.name || 'Uncategorized'}${goal ? `, from ${goal}` : ''}`;
      return {
        icon: category?.icon || 'Tag',
        color: category?.color || '#64748b',
        categoryName: tx.loan ? `${isIncome ? 'Borrowed from' : 'Repaid to'} ${tx.loan}` : tx.settles ? 'Paid back to you' : parts ? `${name} + ${parts.length - 1} more` : name,
        accountLabel: nameOf(tx.accountId),
        amountText: `${isIncome ? '+' : '-'}${amount}`,
        amountClass: isIncome ? 'text-income-text' : 'text-fg',
      };
    };
  }, [accounts, categories, goals, filters.accountId, settings]);
}
