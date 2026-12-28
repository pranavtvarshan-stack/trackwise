import { SyncDataset, SyncMeta, UserSettings } from '../types';
import { isIsoDate } from './dates';
import { extraRevOf } from './extras';
import { GUEST_NAMESPACE, loadRawDatasets, normalizeDataset } from './idbStorage';
import { getStoredSettings } from './storage';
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
      rules: active(data.rules),
      goals: active(data.goals),
      settings,
    },
    null,
    2
  );
}

export function downloadJson(json: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // Some browsers start reading the file only after the click has been handled
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function signedInEmail(): string | null {
  try {
    const email: unknown = JSON.parse(localStorage.getItem('trackwise_auth_user') ?? 'null')?.email;
    return typeof email === 'string' && email ? email : null;
  } catch {
    return null;
  }
}

/** One backup per user with records on this device, read without loading the app. */
export async function createEmergencyBackups(): Promise<{ owner: string; json: string; transactions: number }[]> {
  const datasets = await loadRawDatasets(signedInEmail() ?? GUEST_NAMESPACE);
  return [...datasets].map(([namespace, data]) => ({
    owner: namespace === GUEST_NAMESPACE ? 'offline' : namespace,
    json: createBackup(data, getStoredSettings()),
    transactions: active(data.transactions).length,
  }));
}

export async function downloadEmergencyBackup(): Promise<{ files: number; transactions: number }> {
  const backups = await createEmergencyBackups();
  const date = new Date().toISOString().slice(0, 10);
  for (const { owner, json } of backups) {
    downloadJson(json, `trackwise_backup_${date}_${owner.replace(/[^\w.@-]/g, '_')}.json`);
  }
  return { files: backups.length, transactions: backups.reduce((sum, b) => sum + b.transactions, 0) };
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
    const extraRevs = new Map(existing.map((r) => [r.id, extraRevOf(r)]));
    return (file[name] as T[])
      .filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id !== '' && isValid(r))
      .map((r) => {
        const extraRev = Math.max(extraRevs.get(r.id) ?? 0, extraRevOf(r));
        return {
          ...r,
          rev: Math.max(revs.get(r.id) ?? 0, parseRev(r.rev)) + 1,
          ...(extraRev > 0 && { extraRev: extraRev + 1 }),
          updatedAt: now,
          isDeleted: Boolean(r.isDeleted),
        };
      });
  };
  const isAmount = (n: unknown) => typeof n === 'number' && Number.isFinite(n);

  const restored: SyncDataset = {
    transactions: read('transactions', (t: SyncDataset['transactions'][number]) => isIsoDate(t.date) && isAmount(t.amount) && typeof t.title === 'string'),
    budgets: read('budgets', (b: SyncDataset['budgets'][number]) => isAmount(b.monthlyLimit)),
    recurring: read('recurring', (r: SyncDataset['recurring'][number]) => isAmount(r.amount) && isIsoDate(r.nextDueDate)),
    accounts: read('accounts', (a: SyncDataset['accounts'][number]) => typeof a.name === 'string' && isAmount(a.openingBalance)),
    categories: read('categories', (c: SyncDataset['categories'][number]) => typeof c.name === 'string'),
    paymentMethods: read('paymentMethods', (p: SyncDataset['paymentMethods'][number]) => typeof p.label === 'string'),
    rules: read('rules', (r: SyncDataset['rules'][number]) => typeof r.pattern === 'string' && typeof r.categoryId === 'string'),
    goals: read('goals', (g: SyncDataset['goals'][number]) => typeof g.name === 'string' && isAmount(g.targetAmount) && g.targetAmount > 0 && isAmount(g.currentAmount)),
  };
  // Keep accounts created after the backup was made: other devices may still use them.
  restored.accounts = mergeEntityCollections(current.accounts, restored.accounts, Date.now(), true);
  return { data: normalizeDataset(restored), settings: file.settings as UserSettings | undefined };
}
