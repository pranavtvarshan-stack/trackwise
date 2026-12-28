import { Account, OwedShare, RecurringTransaction, SkippedCycles, SplitPart, Transaction } from '../types';

/**
 * Optional fields added after v2.0. They travel in their own "Details" tab, because adding columns
 * to an existing tab could collide with columns the user put there. They have their own revision,
 * so an older app version that edits a record without knowing about them cannot erase them.
 */
export type ExtrasKind = 'transaction' | 'recurring' | 'account';
export type Extras = Pick<Transaction, 'splits' | 'owed' | 'settles' | 'goalId' | 'goalOut' | 'loan'> &
  Pick<RecurringTransaction, 'transferToAccountId' | 'skip' | 'billDay' | 'endDate' | 'paymentsLeft'> &
  Pick<Account, 'creditLimit' | 'statementDay' | 'dueDay' | 'interestRate'>;

type WithExtras = Transaction | RecurringTransaction | Account;

const KEYS: Record<ExtrasKind, (keyof Extras)[]> = {
  transaction: ['splits', 'owed', 'settles', 'goalId', 'goalOut', 'loan'],
  recurring: ['transferToAccountId', 'skip', 'billDay', 'endDate', 'paymentsLeft'],
  account: ['creditLimit', 'statementDay', 'dueDay', 'interestRate'],
};

const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);
const positive = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;
const dayOfMonth = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 31 ? v : undefined;

const isoDate = (v: unknown): string | undefined => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : undefined);

function list<T>(v: unknown, read: (item: Record<string, unknown>) => T | null): T[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const items = v.map((i) => (i && typeof i === 'object' ? read(i as Record<string, unknown>) : null));
  // One unreadable entry makes the whole list wrong, so it is dropped rather than guessed at
  return items.length > 0 && items.every((i) => i !== null) ? (items as T[]) : undefined;
}

const READ: { [K in keyof Required<Extras>]: (v: unknown) => Extras[K] } = {
  splits: (v) =>
    list<SplitPart>(v, (i) => {
      const [categoryId, amount] = [text(i.categoryId), positive(i.amount)];
      return categoryId && amount ? { categoryId, amount } : null;
    }),
  owed: (v) =>
    list<OwedShare>(v, (i) => {
      const [id, person, amount] = [text(i.id), text(i.person), positive(i.amount)];
      return id && person && amount ? { id, person, amount } : null;
    }),
  settles: text,
  loan: text,
  goalId: text,
  goalOut: (v) => (v === true ? true : undefined),
  skip: (v): SkippedCycles | undefined => {
    if (!v || typeof v !== 'object') return undefined;
    const { from, to, cycles } = v as Record<string, unknown>;
    const [start, end, count] = [isoDate(from), isoDate(to), positive(cycles)];
    return start && end && count ? { from: start, to: end, cycles: Math.floor(count) } : undefined;
  },
  billDay: dayOfMonth,
  endDate: isoDate,
  paymentsLeft: (v) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined),
  transferToAccountId: text,
  creditLimit: positive,
  statementDay: dayOfMonth,
  dueDay: dayOfMonth,
  interestRate: positive,
};

export function kindOf(record: object): ExtrasKind | null {
  if ('frequency' in record) return 'recurring';
  if ('openingBalance' in record) return 'account';
  if ('date' in record && 'accountId' in record) return 'transaction';
  return null;
}

/** Reads the valid extra fields, always in the same order so they can be compared as JSON. */
export function readExtras(kind: ExtrasKind, source: object): Extras {
  const result: Record<string, unknown> = {};
  for (const key of KEYS[kind]) {
    const value = READ[key]((source as Record<string, unknown>)[key]);
    if (value !== undefined) result[key] = value;
  }
  return result as Extras;
}

/** Replaces all the extra fields of a record. */
export function withExtras<R extends object>(record: R, extras: Extras, extraRev: number): R {
  const kind = kindOf(record);
  if (!kind) return record;
  const next = { ...record } as Record<string, unknown>;
  for (const key of KEYS[kind]) delete next[key];
  Object.assign(next, extras);
  if (extraRev > 0) next.extraRev = extraRev;
  else delete next.extraRev;
  return next as R;
}

export const extrasJson = (record: object): string => {
  const kind = kindOf(record);
  return kind ? JSON.stringify(readExtras(kind, record)) : '{}';
};

/** 0 means the record never had any extra fields. */
export function extraRevOf(record: object): number {
  const rev = (record as { extraRev?: unknown }).extraRev;
  if (typeof rev === 'number' && Number.isFinite(rev) && rev > 0) return Math.floor(rev);
  return extrasJson(record) === '{}' ? 0 : 1;
}

/** Drops damaged extra fields, for example from an edited backup file. */
export function cleanExtras<R extends WithExtras>(record: R): R {
  const kind = kindOf(record);
  return kind ? withExtras(record, readExtras(kind, record), extraRevOf(record)) : record;
}

/** Gives the record the newer of the two sets of extra fields. On a tie the winner keeps its own. */
export function mergeExtras<R extends object>(winner: R, a?: R, b?: R): R {
  if (!a || !b) return winner;
  const [revA, revB] = [extraRevOf(a), extraRevOf(b)];
  if (revA === revB) return winner;
  const [source, rev] = revA > revB ? [a, revA] : [b, revB];
  const kind = kindOf(winner);
  return kind ? withExtras(winner, readExtras(kind, source), rev) : winner;
}
