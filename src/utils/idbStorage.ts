import { deleteDB, openDB, DBSchema, IDBPDatabase } from 'idb';
import {
  Account,
  Budget,
  Category,
  CategoryRule,
  PaymentMethodItem,
  RecurringTransaction,
  SavingsGoal,
  SyncDataset,
  SyncMeta,
  Transaction,
} from '../types';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PAYMENT_METHODS,
  INITIAL_BUDGETS,
  INITIAL_RECURRING,
  generateSampleTransactions,
} from '../constants/defaults';
import { mergeDatasets, mergeEntityCollections, parseRev } from '../services/sheets/merge';
import { LEGACY_TIMESTAMP, migrateToAccounts } from './accounts';
import { cleanExtras } from './extras';
import { normalizePaymentMethod } from './formatters';

const DB_NAME = 'trackwise_pro_db';
const DB_VERSION = 4; // v2 adds the accounts store, v3 rules, v4 goals
export const GUEST_NAMESPACE = 'guest';
/** Set when an offline user chooses to sign in, so their offline data moves into the account. */
export const ADOPT_GUEST_KEY = 'trackwise_adopt_guest';
/** Fired when another tab running an older version stops the database from upgrading. */
export const DB_BLOCKED_EVENT = 'trackwise:db-blocked';

interface NamespacedItem<T> {
  namespace: string;
  id: string;
  data: T;
}

interface NamespacedStore<T> {
  key: [string, string]; // [namespace, id]
  value: NamespacedItem<T>;
  indexes: { by_namespace: string };
}

interface TrackWiseDBSchema extends DBSchema {
  transactions: NamespacedStore<Transaction>;
  budgets: NamespacedStore<Budget>;
  recurring: NamespacedStore<RecurringTransaction>;
  categories: NamespacedStore<Category>;
  paymentMethods: NamespacedStore<PaymentMethodItem>;
  accounts: NamespacedStore<Account>;
  rules: NamespacedStore<CategoryRule>;
  goals: NamespacedStore<SavingsGoal>;
}

export type CollectionName = keyof SyncDataset;
export const COLLECTIONS: CollectionName[] = [
  'transactions',
  'budgets',
  'recurring',
  'categories',
  'paymentMethods',
  'accounts',
  'rules',
  'goals',
];

let dbPromise: Promise<IDBPDatabase<TrackWiseDBSchema>> | null = null;
let writesDisabled = false;

export function getDatabase(): Promise<IDBPDatabase<TrackWiseDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<TrackWiseDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        for (const name of COLLECTIONS) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: ['namespace', 'id'] }).createIndex('by_namespace', 'namespace');
          }
        }
      },
      blocked() {
        if (typeof window !== 'undefined') window.dispatchEvent(new Event(DB_BLOCKED_EVENT));
      },
      blocking(_current, _blocked, event) {
        // Let a newer version in another tab upgrade; this tab reopens on its next access.
        (event.target as IDBDatabase).close();
        dbPromise = null;
      },
      terminated() {
        dbPromise = null;
      },
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

/**
 * Request persistent storage from the browser to prevent iOS Safari & mobile browsers
 * from evicting offline IndexedDB records under storage pressure.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
    try {
      const isPersisted = await navigator.storage.persist();
      console.log(`[TrackWise IDB] Storage persistence locked: ${isPersisted}`);
      return isPersisted;
    } catch (err) {
      console.warn('[TrackWise IDB] Failed to lock storage persistence:', err);
    }
  }
  return false;
}

async function loadCollection<K extends CollectionName>(name: K, namespace: string): Promise<SyncDataset[K]> {
  const db = await getDatabase();
  const records = await db.getAllFromIndex(name, 'by_namespace', IDBKeyRange.only(namespace));
  return records.map((r) => r.data) as SyncDataset[K];
}

/** Replaces everything in one collection for one namespace, in a single transaction. */
export async function saveCollection<K extends CollectionName>(
  name: K,
  items: SyncDataset[K],
  namespace: string
): Promise<void> {
  if (writesDisabled) return;
  const db = await getDatabase();
  const tx = db.transaction(name, 'readwrite');
  const store = tx.objectStore(name);
  for (const key of await store.index('by_namespace').getAllKeys(IDBKeyRange.only(namespace))) {
    store.delete(key);
  }
  for (const item of items) {
    store.put({ namespace, id: item.id, data: item } as TrackWiseDBSchema[K]['value']);
  }
  await tx.done;
}

export async function saveDataset(data: SyncDataset, namespace: string): Promise<void> {
  for (const name of COLLECTIONS) await saveCollection(name, data[name], namespace);
}

/** Removes every user's data from this browser and stops this tab from writing any more. */
export async function wipeDatabase(): Promise<void> {
  writesDisabled = true;
  try {
    const db = await getDatabase();
    const tx = db.transaction(COLLECTIONS, 'readwrite');
    for (const name of COLLECTIONS) tx.objectStore(name).clear();
    await tx.done;
  } catch (err) {
    writesDisabled = false;
    throw err;
  }
}

/** Rejects instead of waiting forever, for example while another tab blocks the database. */
function withTimeout<T>(work: Promise<T>, ms = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The database did not respond')), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** Like wipeDatabase, but falls back to deleting the whole database if it cannot be opened or cleared. */
export async function eraseDatabase(): Promise<void> {
  try {
    await withTimeout(wipeDatabase());
  } catch (err) {
    console.warn('[TrackWise IDB] Clearing failed; deleting the database instead:', err);
    await withTimeout(deleteDB(DB_NAME));
    writesDisabled = true;
  }
}

/** Stops this tab from saving, for use when another tab has wiped the data. */
export function disableWrites(): void {
  writesDisabled = true;
}

// ── Normalising stored records ───────────────────────────────────────────────

const normalizeMeta = <T extends SyncMeta>(record: T, fallbackTime?: string): T => ({
  ...record,
  rev: parseRev(record.rev),
  updatedAt: record.updatedAt || fallbackTime || LEGACY_TIMESTAMP,
  isDeleted: Boolean(record.isDeleted),
});

/**
 * Categories and payment methods had no revision before they synced. Untouched defaults get
 * the lowest possible one; anything the user changed ranks above it, so the change wins the merge.
 */
function stampCatalogue<T extends SyncMeta & { id: string }>(items: T[], defaults: T[], now: string): T[] {
  const defaultsById = new Map(defaults.map((d) => [d.id, d]));
  return items.map((item) => {
    if (item.rev) return normalizeMeta(item);
    const original = defaultsById.get(item.id);
    const untouched =
      original !== undefined &&
      Object.entries(original).every(([key, value]) => (item as Record<string, unknown>)[key] === value);
    return normalizeMeta({
      ...item,
      rev: untouched ? 1 : 2,
      updatedAt: item.updatedAt || (untouched ? LEGACY_TIMESTAMP : now),
    });
  });
}

/** Brings records from any earlier version, or a backup file, up to the current shape. */
export function normalizeDataset(data: SyncDataset): SyncDataset {
  const now = new Date().toISOString();
  const migrated = migrateToAccounts(data);
  return {
    transactions: migrated.transactions.map((t) => ({
      ...normalizeMeta(cleanExtras(t), t.createdAt),
      paymentMethod: normalizePaymentMethod(t.paymentMethod),
    })),
    budgets: migrated.budgets.map((b) => normalizeMeta(b)),
    recurring: migrated.recurring.map((r) => ({
      ...normalizeMeta(cleanExtras(r)),
      paymentMethod: normalizePaymentMethod(r.paymentMethod),
    })),
    accounts: migrated.accounts.map((a) => normalizeMeta(cleanExtras(a))),
    categories: stampCatalogue(data.categories.length ? data.categories : DEFAULT_CATEGORIES, DEFAULT_CATEGORIES, now),
    paymentMethods: stampCatalogue(
      data.paymentMethods.length ? data.paymentMethods : DEFAULT_PAYMENT_METHODS,
      DEFAULT_PAYMENT_METHODS,
      now
    ),
    // Missing from backups and data made before these existed
    rules: (data.rules ?? []).map((r) => normalizeMeta(r)),
    goals: (data.goals ?? []).map((g) => normalizeMeta(g)),
  };
}

// ── Legacy localStorage ──────────────────────────────────────────────────────

const LEGACY_KEYS: Partial<Record<CollectionName, string>> = {
  transactions: 'trackwise_transactions_v1',
  categories: 'trackwise_categories_v1',
  paymentMethods: 'trackwise_payment_methods_v1',
  budgets: 'trackwise_budgets_v1',
  recurring: 'trackwise_recurring_v1',
};

/**
 * Moves data from the original localStorage version into IndexedDB. Records already in
 * IndexedDB are kept, and each key is removed only once its data has been saved.
 */
async function migrateFromLocalStorage(namespace: string): Promise<void> {
  if (typeof localStorage === 'undefined') return;
  for (const [name, key] of Object.entries(LEGACY_KEYS) as [CollectionName, string][]) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      const legacy: unknown = JSON.parse(raw);
      const stored = await loadCollection(name, namespace);
      // Earlier versions kept writing the default categories and payment methods here, so
      // they are only meaningful when IndexedDB has none.
      const isCatalogue = name === 'categories' || name === 'paymentMethods';
      if (Array.isArray(legacy) && legacy.length > 0 && !(isCatalogue && stored.length > 0)) {
        const merged = mergeEntityCollections<SyncMeta & { id: string }>(stored, legacy, Date.now(), true);
        // Leave catalogue items without a revision so stampCatalogue can rank them.
        const items = isCatalogue ? legacy : merged;
        await saveCollection(name, items as unknown as SyncDataset[typeof name], namespace);
      }
      localStorage.removeItem(key);
    } catch (err) {
      console.error(`[TrackWise IDB] Could not migrate ${key}; leaving it in place:`, err);
    }
  }
}

/**
 * Everything stored in this browser, by user, exactly as saved. For the crash screen, where
 * normalising the data could fail on the same record that crashed the app.
 */
export async function loadRawDatasets(currentNamespace: string): Promise<Map<string, SyncDataset>> {
  const result = new Map<string, SyncDataset>();
  const add = (namespace: string, name: CollectionName, item: unknown) => {
    if (!item || typeof item !== 'object') return;
    if (!result.has(namespace)) {
      result.set(namespace, emptyDataset());
    }
    const items = result.get(namespace)![name] as unknown as { id?: string }[];
    const { id } = item as { id?: string };
    if (!items.some((existing) => id !== undefined && existing.id === id)) items.push(item);
  };

  const db = await withTimeout(getDatabase());
  for (const name of COLLECTIONS) {
    for (const record of await withTimeout(db.getAll(name))) add(record.namespace, name, record.data);
  }
  // Data from the localStorage version that has not been moved yet
  for (const [name, key] of Object.entries(LEGACY_KEYS) as [CollectionName, string][]) {
    try {
      const legacy: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (Array.isArray(legacy)) legacy.forEach((item) => add(currentNamespace, name, item));
    } catch {
      console.warn(`[TrackWise IDB] ${key} is damaged and was left out of the backup`);
    }
  }
  return result;
}

// ── Sample data and moving offline data into an account ──────────────────────

function createSampleData(): Pick<SyncDataset, 'transactions' | 'budgets' | 'recurring'> {
  return {
    transactions: generateSampleTransactions() as Transaction[],
    budgets: INITIAL_BUDGETS,
    recurring: INITIAL_RECURRING as RecurringTransaction[],
  };
}

/** Sample records the user never edited. They must not end up in a real Google Sheet. */
function withoutUntouchedSamples(data: SyncDataset): SyncDataset {
  const sample = createSampleData();
  const drop = <T extends SyncMeta & { id: string }>(items: T[], samples: { id: string }[]) => {
    const ids = new Set(samples.map((s) => s.id));
    return items.filter((item) => !(ids.has(item.id) && parseRev(item.rev) === 1));
  };
  return {
    ...data,
    transactions: drop(data.transactions, sample.transactions),
    budgets: drop(data.budgets, sample.budgets),
    recurring: drop(data.recurring, sample.recurring),
  };
}

async function loadAll(namespace: string): Promise<SyncDataset> {
  const [transactions, budgets, recurring, categories, paymentMethods, accounts, rules, goals] = await Promise.all([
    loadCollection('transactions', namespace),
    loadCollection('budgets', namespace),
    loadCollection('recurring', namespace),
    loadCollection('categories', namespace),
    loadCollection('paymentMethods', namespace),
    loadCollection('accounts', namespace),
    loadCollection('rules', namespace),
    loadCollection('goals', namespace),
  ]);
  return { transactions, budgets, recurring, categories, paymentMethods, accounts, rules, goals };
}

const emptyDataset = (): SyncDataset => ({
  transactions: [],
  budgets: [],
  recurring: [],
  accounts: [],
  categories: [],
  paymentMethods: [],
  rules: [],
  goals: [],
});

/**
 * Loads everything for one user, running any outstanding migration first. Safe to call
 * repeatedly: each step leaves already-migrated data alone.
 */
export async function loadUserDataset(namespace: string): Promise<SyncDataset> {
  await migrateFromLocalStorage(namespace);
  let stored = await loadAll(namespace);

  if (namespace === GUEST_NAMESPACE) {
    // Sample data is only for people trying the app offline. A signed-in user may have real
    // data in Google Sheets, and samples would be merged into it.
    const initKey = `trackwise_init_${namespace}`;
    const isEmpty = stored.transactions.length + stored.budgets.length + stored.recurring.length === 0;
    if (isEmpty && !localStorage.getItem(initKey)) {
      localStorage.setItem(initKey, 'true');
      stored = { ...stored, ...createSampleData() };
    }
    return normalizeDataset(stored);
  }

  let data = normalizeDataset(stored);
  if (localStorage.getItem(ADOPT_GUEST_KEY)) {
    const guest = await loadAll(GUEST_NAMESPACE);
    if (COLLECTIONS.some((name) => guest[name].length > 0)) {
      data = mergeDatasets(data, withoutUntouchedSamples(normalizeDataset(guest)));
      await saveDataset(data, namespace);
      await saveDataset(emptyDataset(), GUEST_NAMESPACE);
    }
    localStorage.removeItem(ADOPT_GUEST_KEY);
  }
  return data;
}
