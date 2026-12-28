import { differenceInCalendarDays } from 'date-fns';
import { Transaction } from '../types';

/** Offline data is only on this device. Signed in, there is a copy in Google Sheets, so it is less urgent. */
export const REMIND_AFTER_DAYS = { offline: 30, synced: 90 };
export const SNOOZE_DAYS = 7;

const backupKey = (namespace: string) => `trackwise_last_backup_${namespace}`;
const snoozeKey = (namespace: string) => `trackwise_backup_snooze_${namespace}`;

export const readLastBackup = (namespace: string): string | null => localStorage.getItem(backupKey(namespace));
export const saveLastBackup = (namespace: string, now: string): void => localStorage.setItem(backupKey(namespace), now);
export const readSnooze = (namespace: string): string | null => localStorage.getItem(snoozeKey(namespace));
export const saveSnooze = (namespace: string, now: string): void => localStorage.setItem(snoozeKey(namespace), now);

const daysSince = (iso: string | null | undefined, now: Date): number | null => {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime()) ? differenceInCalendarDays(now, date) : null;
};

/** Days since the last backup, or since the first entry if there never was one. Null when no reminder is due. */
export function backupDue(
  { lastBackup, snoozedAt, transactions, isSynced, now }: {
    lastBackup: string | null;
    snoozedAt: string | null;
    transactions: Pick<Transaction, 'createdAt'>[];
    isSynced: boolean;
    now: Date;
  }
): number | null {
  if (transactions.length === 0) return null;
  const snoozed = daysSince(snoozedAt, now);
  if (snoozed !== null && snoozed >= 0 && snoozed < SNOOZE_DAYS) return null;
  const first = transactions.reduce((min, t) => (t.createdAt && t.createdAt < min ? t.createdAt : min), now.toISOString());
  const days = daysSince(lastBackup, now) ?? daysSince(first, now) ?? 0;
  return days >= (isSynced ? REMIND_AFTER_DAYS.synced : REMIND_AFTER_DAYS.offline) ? days : null;
}
