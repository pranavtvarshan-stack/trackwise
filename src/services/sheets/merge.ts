import { SyncDataset, SyncMeta, Transaction } from '../../types';
import { mergeExtras } from '../../utils/extras';

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export type SyncableRecord = SyncMeta & { id: string };

export function parseRev(val: unknown): number {
  const num = typeof val === 'number' ? val : parseInt(String(val ?? '').trim(), 10);
  return Number.isFinite(num) && num >= 1 ? Math.floor(num) : 1;
}

function parseTimestampMs(iso?: string): number {
  const ms = iso ? Date.parse(iso) : 0;
  return Number.isFinite(ms) ? ms : 0;
}

/** True if a record was soft-deleted more than 30 days ago. */
export function isExpiredTombstone(item: SyncableRecord, nowMs: number = Date.now()): boolean {
  if (!item.isDeleted) return false;
  const updatedMs = parseTimestampMs(item.updatedAt);
  return updatedMs > 0 && nowMs - updatedMs > TOMBSTONE_TTL_MS;
}

export function hasExpiredTombstones(...collections: SyncableRecord[][]): boolean {
  const now = Date.now();
  return collections.some((items) => items.some((item) => isExpiredTombstone(item, now)));
}

/**
 * Deterministic per-ID reconciliation:
 * 1. An ID on one side only is kept.
 * 2. On both sides, the higher `rev` wins (immune to clock drift), then the later `updatedAt`.
 *    An exact tie keeps the local copy, so a hand-edited Sheet cell never overwrites it.
 * 3. The optional fields in utils/extras.ts are versioned apart from the rest of the record.
 * 4. Deletions older than 30 days are dropped, unless `keepTombstones` is set.
 */
export function mergeEntityCollections<T extends SyncableRecord>(
  localItems: T[],
  remoteItems: T[],
  nowMs: number = Date.now(),
  keepTombstones = false
): T[] {
  const winners = new Map<string, T>();
  const rivals = new Map<string, [T, T]>();
  for (const item of localItems) if (item?.id) winners.set(item.id, item);
  for (const remote of remoteItems) {
    if (!remote?.id) continue;
    const local = winners.get(remote.id);
    if (!local) {
      winners.set(remote.id, remote);
      continue;
    }
    rivals.set(remote.id, [local, remote]);
    const revDiff = parseRev(remote.rev) - parseRev(local.rev);
    const timeDiff = parseTimestampMs(remote.updatedAt) - parseTimestampMs(local.updatedAt);
    if (revDiff > 0 || (revDiff === 0 && timeDiff > 0)) winners.set(remote.id, remote);
  }

  const merged: T[] = [];
  for (const winner of winners.values()) {
    if (!keepTombstones && isExpiredTombstone(winner, nowMs)) continue;
    merged.push({
      ...mergeExtras(winner, ...(rivals.get(winner.id) ?? [])),
      rev: parseRev(winner.rev),
      isDeleted: Boolean(winner.isDeleted),
      syncStatus: 'synced',
    });
  }
  return merged;
}

export function receiptRevOf(tx: Transaction): number {
  return tx.receiptRev ?? (tx.receiptUrl ? 1 : 0);
}

/** Receipts are versioned separately, because the image itself never travels in the Transactions tab. */
function mergeReceipt(winner: Transaction, a?: Transaction, b?: Transaction): Transaction {
  if (!a || !b) return winner;
  const [revA, revB] = [receiptRevOf(a), receiptRevOf(b)];
  if (revA === 0 && revB === 0) return winner;
  const [source, other] = revA >= revB ? [a, b] : [b, a];
  const sameRev = revA === revB;
  const deleted = Boolean(source.receiptDeleted);
  return {
    ...winner,
    receiptRev: receiptRevOf(source),
    receiptDeleted: deleted || undefined,
    receiptUrl: deleted ? undefined : source.receiptUrl ?? (sameRev ? other.receiptUrl : undefined),
    receiptDriveId: deleted ? undefined : source.receiptDriveId ?? (sameRev ? other.receiptDriveId : undefined),
  };
}

export function mergeTransactions(
  local: Transaction[],
  remote: Transaction[],
  nowMs: number = Date.now(),
  keepTombstones = false
): Transaction[] {
  const localById = new Map(local.map((t) => [t.id, t]));
  const remoteById = new Map(remote.map((t) => [t.id, t]));
  return mergeEntityCollections(local, remote, nowMs, keepTombstones).map((tx) =>
    mergeReceipt(tx, localById.get(tx.id), remoteById.get(tx.id))
  );
}

/**
 * Merges two copies of a user's data. Accounts, categories and payment methods keep their
 * tombstones forever: a new device starts with the built-in ones, and only a tombstone
 * stops a deleted built-in from coming back.
 */
export function mergeDatasets(
  local: SyncDataset,
  remote: SyncDataset,
  { nowMs = Date.now(), keepTombstones = false }: { nowMs?: number; keepTombstones?: boolean } = {}
): SyncDataset {
  return {
    transactions: mergeTransactions(local.transactions, remote.transactions, nowMs, keepTombstones),
    budgets: mergeEntityCollections(local.budgets, remote.budgets, nowMs, keepTombstones),
    recurring: mergeEntityCollections(local.recurring, remote.recurring, nowMs, keepTombstones),
    accounts: mergeEntityCollections(local.accounts, remote.accounts, nowMs, true),
    categories: mergeEntityCollections(local.categories, remote.categories, nowMs, true),
    paymentMethods: mergeEntityCollections(local.paymentMethods, remote.paymentMethods, nowMs, true),
    rules: mergeEntityCollections(local.rules, remote.rules, nowMs, keepTombstones),
    goals: mergeEntityCollections(local.goals, remote.goals, nowMs, keepTombstones),
  };
}
