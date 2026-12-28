import { addDays, format, parseISO } from 'date-fns';
import { Account, RecurringTransaction } from '../types';
import { isUsableAccount } from './accounts';
import { roundMoney } from './formatters';
import { canLog, dueAfter, hasCycle, isLive } from './recurring';

export const FORECAST_DAYS = 30;

export interface BillShortage {
  accountId: string;
  /** The first bill the account cannot cover. */
  title: string;
  date: string;
  /** Other bills on that date that it cannot cover either. */
  others: number;
  /** What is missing on that date. */
  shortBy: number;
  /** Bills on later dates that it cannot cover either. */
  later: { title: string; date: string }[];
  /** What is missing to get through every bill in the period. */
  totalShort: number;
  /** Money in the account that is left out because it is set aside for goals. */
  reserved: number;
  /** Recurring income was counted, which may not arrive on time. */
  countsIncome: boolean;
  /** Another account that can spare what is missing on that date, after its own bills. */
  payFromId?: string;
  /** That account can spare the amount for the whole period too. */
  canPayAll: boolean;
}

interface Flow {
  date: string;
  amount: number; // negative for money going out
  title: string;
}

/**
 * Follows each account through its recurring items for the next 30 days, in date order, leaving out
 * money set aside for goals. On the same day income counts first. Overdue items count as due today.
 */
export function billShortages(
  accounts: Account[],
  balances: ReadonlyMap<string, number>,
  reserved: ReadonlyMap<string, number>,
  recurring: RecurringTransaction[],
  today: string
): BillShortage[] {
  const end = format(addDays(parseISO(today), FORECAST_DAYS), 'yyyy-MM-dd');
  const flows = new Map<string, Flow[]>();
  const add = (id: string | undefined, flow: Flow) => {
    if (id) flows.set(id, [...(flows.get(id) ?? []), flow]);
  };
  for (const item of recurring) {
    if (!isLive(item) || !canLog(item)) continue;
    for (let i = 0; i < 1000 && hasCycle(item, i); i++) {
      const due = dueAfter(item, i);
      if (due > end) break;
      const flow = { date: due < today ? today : due, title: item.title };
      add(item.accountId, { ...flow, amount: item.type === 'income' ? item.amount : -item.amount });
      if (item.type === 'transfer') add(item.transferToAccountId, { ...flow, amount: item.amount });
    }
  }

  const spare = new Map<string, number>();
  const found: BillShortage[] = [];
  for (const account of accounts.filter((a) => isUsableAccount(a) && a.type !== 'credit_card')) {
    const kept = reserved.get(account.id) ?? 0;
    let running = roundMoney((balances.get(account.id) ?? 0) - kept);
    let lowest = running;
    let hasIncome = false;
    let shortage: Omit<BillShortage, 'totalShort' | 'canPayAll'> | null = null;
    const ordered = (flows.get(account.id) ?? []).sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
    for (const flow of ordered) {
      running = roundMoney(running + flow.amount);
      lowest = Math.min(lowest, running);
      if (flow.amount > 0) hasIncome = true;
      else if (running < 0) {
        shortage ??= { accountId: account.id, title: flow.title, date: flow.date, others: -1, shortBy: 0, later: [], reserved: kept, countsIncome: hasIncome };
        if (flow.date > shortage.date) shortage.later.push({ title: flow.title, date: flow.date });
        else {
          shortage.others++;
          shortage.shortBy = -lowest;
        }
      }
    }
    spare.set(account.id, Math.max(0, lowest));
    if (shortage) found.push({ ...shortage, totalShort: -lowest, canPayAll: false });
  }
  return found
    .map((s) => {
      const best = [...spare].filter(([id, amount]) => id !== s.accountId && amount >= s.shortBy).sort((a, b) => b[1] - a[1])[0];
      return { ...s, payFromId: best?.[0], canPayAll: Boolean(best) && best[1] >= s.totalShort };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
