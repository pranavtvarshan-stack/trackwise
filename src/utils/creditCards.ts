import { addDays, addMonths, format, getDaysInMonth, parseISO, setDate, startOfMonth } from 'date-fns';
import { Account, Transaction } from '../types';
import { accountForMethod, isUsableAccount } from './accounts';
import { TransactionDraft } from './duplicate';
import { roundMoney } from './formatters';

const iso = (d: Date) => format(d, 'yyyy-MM-dd');

/** That day of the month, or the last day if the month is shorter. */
const dayIn = (month: Date, day: number): Date => setDate(month, Math.min(day, getDaysInMonth(month)));

/**
 * The cycle that has not been billed yet. The statement day itself still belongs to the statement
 * made on it, so a new cycle starts the day after.
 */
export function currentCycle(statementDay: number, today: string): { start: string; end: string } {
  const month = startOfMonth(parseISO(today));
  const thisStatement = dayIn(month, statementDay);
  const isBilled = today > iso(thisStatement);
  return {
    start: iso(addDays(isBilled ? thisStatement : dayIn(addMonths(month, -1), statementDay), 1)),
    end: iso(isBilled ? dayIn(addMonths(month, 1), statementDay) : thisStatement),
  };
}

/** The next time a payment is due, today included. */
export function nextDueDate(dueDay: number, today: string): string {
  const month = startOfMonth(parseISO(today));
  const thisMonth = iso(dayIn(month, dueDay));
  return thisMonth >= today ? thisMonth : iso(dayIn(addMonths(month, 1), dueDay));
}

export interface CardStatus {
  /** What is owed. 0 when the card is in credit. */
  used: number;
  available?: number;
  /** Whole percent, and can go over 100. Undefined without a limit. */
  utilization?: number;
  cycle?: { start: string; end: string; spent: number };
  dueDate?: string;
}

export function cardStatus(card: Account, balance: number, transactions: Transaction[], today: string): CardStatus {
  const used = roundMoney(Math.max(0, -balance));
  const status: CardStatus = { used };
  if (card.creditLimit) {
    status.available = roundMoney(card.creditLimit - used);
    status.utilization = Math.round((used / card.creditLimit) * 100);
  }
  if (card.statementDay) {
    const { start, end } = currentCycle(card.statementDay, today);
    const spent = transactions
      .filter((t) => !t.isDeleted && t.type === 'expense' && t.accountId === card.id && t.date >= start && t.date <= end)
      .reduce((sum, t) => sum + t.amount, 0);
    status.cycle = { start, end, spent: roundMoney(spent) };
  }
  if (card.dueDay) status.dueDate = nextDueDate(card.dueDay, today);
  return status;
}

/** A transfer from a bank account that clears what the card owes. Null if there is nothing to pay or to pay it from. */
export function billPayment(card: Account, used: number, accounts: Account[]): TransactionDraft | null {
  const payers = accounts.filter((a) => isUsableAccount(a) && a.type !== 'credit_card' && a.type !== 'cash');
  const from = accountForMethod(payers, 'UPI', '');
  if (used <= 0 || !from) return null;
  return {
    type: 'transfer',
    title: `${card.name} bill payment`,
    amount: used,
    accountId: from,
    transferToAccountId: card.id,
    paymentMethod: 'UPI',
    categoryId: '',
  };
}
