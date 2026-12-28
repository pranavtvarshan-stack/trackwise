import { differenceInCalendarMonths, parseISO } from 'date-fns';
import { SavingsGoal } from '../types';
import { roundMoney } from './formatters';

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

export function goalProgress(goal: SavingsGoal, today: string): GoalProgress {
  const remaining = roundMoney(Math.max(0, goal.targetAmount - goal.currentAmount));
  const isReached = remaining === 0;
  const percentage = isReached ? 100 : Math.max(0, Math.min(99, Math.round((goal.currentAmount / goal.targetAmount) * 100)));
  const progress: GoalProgress = { percentage, remaining, isReached, isPastDue: false };
  if (isReached || !goal.targetDate) return progress;
  if (goal.targetDate < today) return { ...progress, isPastDue: true };
  const monthsLeft = Math.max(1, differenceInCalendarMonths(parseISO(goal.targetDate), parseISO(today)));
  // Rounded up to a whole paisa, so the last month never falls short
  return { ...progress, monthsLeft, monthly: Math.ceil(roundMoney((remaining / monthsLeft) * 100)) / 100 };
}
