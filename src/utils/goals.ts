import { differenceInCalendarMonths, parseISO } from 'date-fns';
import { SavingsGoal, Transaction } from '../types';
import { roundMoney } from './formatters';
import { ownAmount } from './shares';

/*
 * Money saved for a goal still belongs to the user, so it never changes the total. It is only set
 * apart from what is free to spend. What a goal holds is worked out from its transactions:
 *  - a transfer with `goalId` puts money in, kept in the account it arrives in. From and to can be the
 *    same account, which moves nothing and only sets the money apart;
 *  - with `goalOut` as well, the transfer takes money out of the account it leaves;
 *  - an expense with `goalId` was paid with the goal's money.
 * Editing or deleting any of them, on any device, therefore corrects the goal too.
 */

export interface GoalMovement {
  tx: Transaction;
  kind: 'in' | 'out' | 'spent';
  /** For money leaving, `goalBalances` lowers this to what the goal really had. */
  amount: number;
  accountId: string;
}

export function goalMovement(tx: Transaction): GoalMovement | null {
  if (!tx.goalId || tx.isDeleted) return null;
  if (tx.type === 'transfer') {
    return tx.goalOut
      ? { tx, kind: 'out', amount: tx.amount, accountId: tx.accountId }
      : { tx, kind: 'in', amount: tx.amount, accountId: tx.transferToAccountId ?? tx.accountId };
  }
  // What friends will pay back is not the goal's money
  return tx.type === 'expense' ? { tx, kind: 'spent', amount: ownAmount(tx), accountId: tx.accountId } : null;
}

export interface GoalBalance {
  /** Still set aside. */
  saved: number;
  /** Already paid out of the goal. */
  spent: number;
  /** Where the saved money is. The key is '' for a starting amount without an account. */
  byAccount: Map<string, number>;
  movements: GoalMovement[]; // newest first
}

export function goalBalances(goals: SavingsGoal[], transactions: Transaction[]): Map<string, GoalBalance> {
  const all = new Map<string, GoalMovement[]>();
  for (const tx of transactions) {
    const movement = goalMovement(tx);
    if (movement) all.set(tx.goalId!, [...(all.get(tx.goalId!) ?? []), movement]);
  }
  return new Map(
    goals.map((goal) => {
      const movements = (all.get(goal.id) ?? []).sort((a, b) => b.tx.date.localeCompare(a.tx.date));
      const held = new Map<string, number>();
      const add = (id: string, n: number) => held.set(id, roundMoney((held.get(id) ?? 0) + n));
      if (goal.currentAmount > 0) add(goal.linkedAccountId ?? '', goal.currentAmount);
      for (const m of movements) if (m.kind === 'in') add(m.accountId, m.amount);
      /** Takes from the account that paid first, then from wherever the most is. Never more than there is. */
      const take = (m: GoalMovement): number => {
        let left = m.amount;
        const order = [...held.keys()].sort(
          (a, b) => Number(b === m.accountId) - Number(a === m.accountId) || held.get(b)! - held.get(a)! || a.localeCompare(b)
        );
        for (const id of order) {
          const part = Math.min(left, Math.max(0, held.get(id)!));
          add(id, -part);
          left = roundMoney(left - part);
        }
        m.amount = roundMoney(m.amount - left);
        return m.amount;
      };
      for (const m of movements) if (m.kind === 'out') take(m);
      let spent = 0;
      for (const m of movements) if (m.kind === 'spent') spent += take(m);
      const byAccount = new Map([...held].filter(([, amount]) => amount > 0));
      const saved = roundMoney([...byAccount.values()].reduce((sum, n) => sum + n, 0));
      return [goal.id, { saved, spent: roundMoney(spent), byAccount, movements }];
    })
  );
}

/** How much of each account is set aside for goals. */
export function reservedByAccount(balances: Map<string, GoalBalance>): Map<string, number> {
  const reserved = new Map<string, number>();
  for (const { byAccount } of balances.values()) {
    for (const [id, amount] of byAccount) if (id) reserved.set(id, roundMoney((reserved.get(id) ?? 0) + amount));
  }
  return reserved;
}

/**
 * What these transactions put into goals (minus what was taken out) and paid from them.
 * A deleted goal no longer counts.
 */
export function goalFlow(balances: Map<string, GoalBalance>, transactions: Transaction[]): { added: number; paid: number } {
  const ids = new Set(transactions.filter((tx) => tx.goalId).map((tx) => tx.id));
  let added = 0;
  let paid = 0;
  for (const { movements } of balances.values()) {
    for (const m of movements) {
      if (!ids.has(m.tx.id)) continue;
      if (m.kind === 'spent') paid += m.amount;
      else added += m.kind === 'in' ? m.amount : -m.amount;
    }
  }
  return { added: roundMoney(added), paid: roundMoney(paid) };
}

/** The transfer that puts money into a goal or takes it out. */
export function goalTransfer(
  goal: SavingsGoal,
  details: { amount: number; date: string; from: string; to: string; paymentMethod: string; isOut?: boolean }
): Omit<Transaction, 'id' | 'createdAt'> {
  return {
    title: `${details.isOut ? 'Taken from' : 'Saved for'} ${goal.name}`,
    amount: details.amount,
    type: 'transfer',
    categoryId: '',
    date: details.date,
    accountId: details.from,
    transferToAccountId: details.to,
    paymentMethod: details.paymentMethod,
    tags: [],
    goalId: goal.id,
    goalOut: details.isOut || undefined,
  };
}

export interface GoalProgress {
  /** Whole percent, never shown as 100 before the target is really reached. */
  percentage: number;
  remaining: number;
  isReached: boolean;
  isPastDue: boolean;
  monthsLeft?: number;
  /** What to put aside each month to get there on time. */
  monthly?: number;
}

/** `total` is everything saved so far. Paying for the trip from its goal does not undo the progress. */
export function goalProgress(goal: SavingsGoal, today: string, total = goal.currentAmount): GoalProgress {
  const remaining = roundMoney(Math.max(0, goal.targetAmount - total));
  const isReached = remaining === 0;
  const percentage = isReached ? 100 : Math.max(0, Math.min(99, Math.round((total / goal.targetAmount) * 100)));
  const progress: GoalProgress = { percentage, remaining, isReached, isPastDue: false };
  if (isReached || !goal.targetDate) return progress;
  if (goal.targetDate < today) return { ...progress, isPastDue: true };
  const monthsLeft = Math.max(1, differenceInCalendarMonths(parseISO(goal.targetDate), parseISO(today)));
  // Rounded up to a whole paisa, so the last month never falls short
  return { ...progress, monthsLeft, monthly: Math.ceil(roundMoney((remaining / monthsLeft) * 100)) / 100 };
}
