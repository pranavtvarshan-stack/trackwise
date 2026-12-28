import { SyncDataset, SyncMeta, UserSettings } from '../types';
import { isIsoDate } from './dates';
import { normalizeDataset } from './idbStorage';
import { mergeEntityCollections, parseRev } from '../services/sheets/merge';

const active = <T extends SyncMeta>(items: T[]): T[] => items.filter((item) => !item.isDeleted);

export function createBackup(data: SyncDataset, settings: UserSettings): string {
  return JSON.stringify(
    {
      version: '2.0',
      exportDate: new Date().toISOString(),
      transactions: active(data.transactions),
      budgets: active(data.budgets),
      recurring: active(data.recurring),
      accounts: active(data.accounts),
      categories: active(data.categories),
      paymentMethods: active(data.paymentMethods),
      settings,
    },
    null,
    2
  );
}

/**
 * Reads a backup from this or any earlier version. Collections missing from the file keep
 * their current contents. Restored records get a new revision, so they also win over
 * deletions already in Google Sheets. Returns null if the file is not a TrackWise backup.
 */
export function restoreBackup(
  json: string,
  current: SyncDataset
): { data: SyncDataset; settings?: UserSettings } | null {
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(json);
  } catch {
    return null;
  }
  if (!file || typeof file !== 'object' || !Array.isArray(file.transactions)) return null;

  const now = new Date().toISOString();
  const read = <T extends SyncMeta & { id: string }>(name: keyof SyncDataset, isValid: (r: T) => boolean): T[] => {
    const existing = current[name] as unknown as T[];
    if (!Array.isArray(file[name])) return existing;
    const revs = new Map(existing.map((r) => [r.id, parseRev(r.rev)]));
    return (file[name] as T[])
      .filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id !== '' && isValid(r))
      .map((r) => ({
        ...r,
        rev: Math.max(revs.get(r.id) ?? 0, parseRev(r.rev)) + 1,
        updatedAt: now,
        isDeleted: Boolean(r.isDeleted),
      }));
  };
  const isAmount = (n: unknown) => typeof n === 'number' && Number.isFinite(n);

  const restored: SyncDataset = {
    transactions: read('transactions', (t: SyncDataset['transactions'][number]) => isIsoDate(t.date) && isAmount(t.amount) && typeof t.title === 'string'),
    budgets: read('budgets', (b: SyncDataset['budgets'][number]) => isAmount(b.monthlyLimit)),
    recurring: read('recurring', (r: SyncDataset['recurring'][number]) => isAmount(r.amount) && isIsoDate(r.nextDueDate)),
    accounts: read('accounts', (a: SyncDataset['accounts'][number]) => typeof a.name === 'string' && isAmount(a.openingBalance)),
    categories: read('categories', (c: SyncDataset['categories'][number]) => typeof c.name === 'string'),
    paymentMethods: read('paymentMethods', (p: SyncDataset['paymentMethods'][number]) => typeof p.label === 'string'),
  };
  // Keep accounts created after the backup was made: other devices may still use them.
  restored.accounts = mergeEntityCollections(current.accounts, restored.accounts, Date.now(), true);
  return { data: normalizeDataset(restored), settings: file.settings as UserSettings | undefined };
}
