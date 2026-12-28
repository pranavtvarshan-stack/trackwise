import { addDays, addMonths, format, getDaysInMonth, parseISO, setDate, startOfMonth } from 'date-fns';
import { Account, Transaction } from '../types';
import { accountForMethod, balanceEffect, isUsableAccount } from './accounts';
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
  /** The user's own money on the card, from paying more than was owed. */
  extra: number;
  /** What can still be spent: the unused limit and any extra money. */
  available?: number;
  /** Whole percent, and can go over 100. Undefined without a limit. */
  utilization?: number;
  cycle?: { start: string; end: string; spent: number };
  dueDate?: string;
}

export function cardStatus(card: Account, balance: number, transactions: Transaction[], today: string): CardStatus {
  const used = roundMoney(Math.max(0, -balance));
  const status: CardStatus = { used, extra: roundMoney(Math.max(0, balance)) };
  if (card.creditLimit) {
    status.available = roundMoney(card.creditLimit + balance);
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

export interface CardBill {
  /** The day the last statement was made. */
  statementDate: string;
  /** What was owed on that day. */
  billed: number;
  paid: number;
  remaining: number;
  dueDate?: string;
  isOverdue: boolean;
}

/** The last statement and what is left of it. Null without a statement day, or if nothing was owed. */
export function cardBill(card: Account, transactions: Transaction[], today: string): CardBill | null {
  if (!card.statementDay) return null;
  const statementDate = iso(addDays(parseISO(currentCycle(card.statementDay, today).start), -1));
  let balance = card.openingBalance;
  let credits = 0;
  for (const tx of transactions) {
    const effect = balanceEffect(tx, card.id);
    if (tx.date <= statementDate) balance += effect;
    else if (effect > 0 && tx.date <= today) credits += effect;
  }
  const billed = roundMoney(Math.max(0, -balance));
  if (billed === 0) return null;
  const paid = roundMoney(Math.min(billed, credits));
  const remaining = roundMoney(billed - paid);
  const dueDate = card.dueDay ? nextDueDate(card.dueDay, iso(addDays(parseISO(statementDate), 1))) : undefined;
  return { statementDate, billed, paid, remaining, dueDate, isOverdue: remaining > 0 && dueDate !== undefined && dueDate < today };
}

/**
 * About what the bank charges if the rest of the bill is not paid on time: interest on every day the
 * billed amount was owed, from the day of each purchase. Banks differ, so this is never added by itself.
 */
export function interestEstimate(
  card: Account,
  bill: CardBill,
  transactions: Transaction[],
  today: string
): { soFar: number; perDay: number } | null {
  if (!card.interestRate || !card.statementDay || !bill.dueDate || bill.remaining === 0) return null;
  const start = currentCycle(card.statementDay, bill.statementDate).start;
  const end = bill.dueDate > today ? bill.dueDate : today;
  // Purchases after the statement belong to the next bill
  const effects = transactions
    .map((tx) => ({ date: tx.date, effect: balanceEffect(tx, card.id) }))
    .filter((e) => e.effect > 0 || (e.effect < 0 && e.date <= bill.statementDate));
  let owedDays = 0;
  for (let day = start; day < end; day = iso(addDays(parseISO(day), 1))) {
    const balance = effects.reduce((sum, e) => (e.date <= day ? sum + e.effect : sum), card.openingBalance);
    owedDays += Math.max(0, -balance);
  }
  const rate = card.interestRate / 100 / 365;
  return { soFar: roundMoney(owedDays * rate), perDay: roundMoney(bill.remaining * rate) };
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
