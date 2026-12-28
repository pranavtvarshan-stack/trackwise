import { Transaction } from '../types';
import { roundMoney } from './formatters';

/*
 * Money borrowed from a person. Borrowing is an income entry with `loan`, and repaying is an expense
 * entry with the same name. Neither counts as income or spending, because the money was never the user's.
 */

export interface Loan {
  person: string;
  borrowed: number;
  repaid: number;
  remaining: number;
}

const keyOf = (person: string) => person.trim().toLowerCase();

/** What the user still owes each person, largest first. Fully repaid ones are left out. */
export function openLoans(transactions: Transaction[]): Loan[] {
  const loans = new Map<string, Loan>();
  for (const tx of transactions) {
    if (tx.isDeleted || !tx.loan || tx.type === 'transfer') continue;
    const key = keyOf(tx.loan);
    const loan = loans.get(key) ?? { person: tx.loan.trim(), borrowed: 0, repaid: 0, remaining: 0 };
    const field = tx.type === 'income' ? 'borrowed' : 'repaid';
    loans.set(key, { ...loan, [field]: roundMoney(loan[field] + tx.amount) });
  }
  return [...loans.values()]
    .map((l) => ({ ...l, remaining: roundMoney(l.borrowed - l.repaid) }))
    .filter((l) => l.remaining > 0)
    .sort((a, b) => b.remaining - a.remaining || a.person.localeCompare(b.person));
}
