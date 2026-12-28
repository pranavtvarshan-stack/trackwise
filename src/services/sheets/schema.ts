import {
  Account,
  AccountType,
  Budget,
  Category,
  CategoryRule,
  PaymentMethodItem,
  RecurringTransaction,
  SavingsGoal,
  SyncDataset,
  Transaction,
} from '../../types';
import { accountIdForLegacyPaymentMethod, LEGACY_TIMESTAMP } from '../../utils/accounts';
import { ExtrasKind, extraRevOf, extrasJson, readExtras, withExtras } from '../../utils/extras';
import { isIsoDate, parseFlexibleDate } from '../../utils/dates';
import { normalizePaymentMethod, stripCurrency } from '../../utils/formatters';
import { parseRev, receiptRevOf } from './merge';

export type Cell = string | number | boolean;

/** Google Sheets rejects cells over 50,000 characters. */
const MAX_TEXT_CHARS = 49_000;
/** Receipts whose data URL fits in this are stored in the Sheet; larger ones go to Drive. */
export const MAX_INLINE_RECEIPT_CHARS = 45_000;

export interface SerializeContext {
  nowIso: string;
  currencySymbol: string;
  balances: Map<string, number>;
}

type ParsedRow<T> =
  | { kind: 'ok'; item: T; needsRewrite?: boolean }
  | { kind: 'skip' }
  | { kind: 'invalid'; reason: string };

export interface TabSpec<T extends { id: string }> {
  title: string;
  headers: string[];
  /** Columns present in every released version. Later ones may be blank in an older Sheet. */
  coreColumns: number;
  parse: (row: Cell[]) => ParsedRow<T>;
  serialize: (item: T, ctx: SerializeContext) => Cell[];
  /** Everything that matters for "is this row already up to date?" */
  canonical: (item: T) => string;
}

export interface SheetIssue {
  tab: string;
  row: number;
  reason: string;
}

export interface RemoteTab<T> {
  items: T[];
  rowById: Map<string, number>;
  /** Rows written by an older version that are missing newer columns. */
  rewriteIds: Set<string>;
  issues: SheetIssue[];
  headerNeedsWrite: boolean;
}

/** The Sheet's layout was changed so that reading or writing it would not be safe. */
export class SheetStructureError extends Error {
  constructor(public readonly tab: string, message: string) {
    super(message);
    this.name = 'SheetStructureError';
  }
}

// ── Cell helpers ─────────────────────────────────────────────────────────────

const str = (cell: Cell | undefined): string => String(cell ?? '').trim();
const isBlank = (cell: Cell | undefined): boolean => str(cell) === '';
const bool = (cell: Cell | undefined): boolean => cell === true || str(cell).toLowerCase() === 'true';
const flag = (value: unknown): Cell => (value ? 'TRUE' : 'FALSE');
const optional = (cell: Cell | undefined): string | undefined => str(cell) || undefined;

/**
 * User-written text. The leading apostrophe makes Sheets store it literally, so "=SUM(...)"
 * in a bank narration never runs as a formula and "1/2" never turns into a date.
 */
export const textCell = (value: string | undefined): string =>
  value ? `'${value.slice(0, MAX_TEXT_CHARS)}` : '';

/** Reads a number even if the cell was reformatted as currency. NaN when it is not a number. */
export function parseSheetNumber(cell: Cell | undefined): number {
  if (typeof cell === 'number') return cell;
  const cleaned = stripCurrency(str(cell)).replace(/[,\s]/g, '');
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned) ? parseFloat(cleaned) : NaN;
}

function parseSheetDate(cell: Cell | undefined): string | null {
  const raw = str(cell);
  return isIsoDate(raw) ? raw : parseFlexibleDate(raw, null);
}

const invalid = (reason: string): { kind: 'invalid'; reason: string } => ({ kind: 'invalid', reason });
const SKIP = { kind: 'skip' } as const;

// ── Tabs ─────────────────────────────────────────────────────────────────────

const TX_CORE = 11;
export const transactionsTab: TabSpec<Transaction> = {
  title: 'Transactions',
  headers: [
    'ID', 'Date', 'Title', 'Type', 'Category ID', 'Amount', 'Payment Method', 'Notes', 'Tags',
    'Updated At', 'Is Deleted', 'Rev', 'Account ID', 'Transfer To Account ID', 'Import Key', 'Row Check',
  ],
  coreColumns: TX_CORE,
  parse: (row) => {
    if (row.slice(0, TX_CORE).every(isBlank)) return SKIP;
    const id = str(row[0]);
    if (!id) return invalid('it has no ID');
    const isDeleted = bool(row[10]);
    const type = str(row[3]).toLowerCase();
    const date = parseSheetDate(row[1]);
    const amount = parseSheetNumber(row[5]);
    if (!isDeleted) {
      if (type !== 'income' && type !== 'expense' && type !== 'transfer') return invalid('the type is not recognised');
      if (!date) return invalid('the date is not recognised');
      if (!Number.isFinite(amount) || amount < 0) return invalid('the amount is not a number');
    }
    // An older app version rewrites columns A-L only, which can leave another row's values
    // in the newer columns. They count only if the row check still matches this ID.
    const extended = str(row[15]) === id;
    const paymentMethod = normalizePaymentMethod(str(row[6]));
    const accountId = (extended && str(row[12])) || accountIdForLegacyPaymentMethod(paymentMethod);
    const transferTo = extended ? str(row[13]) : '';
    // Within one account it moves nothing: it only sets money aside for a goal
    if (!isDeleted && type === 'transfer' && !transferTo) {
      return invalid('the transfer has no valid destination account');
    }
    const updatedAt = str(row[9]) || LEGACY_TIMESTAMP;
    return {
      kind: 'ok',
      needsRewrite: !extended,
      item: {
        id,
        date: date ?? '1970-01-01',
        title: str(row[2]) || 'Untitled',
        type: type === 'income' || type === 'transfer' ? type : 'expense',
        categoryId: str(row[4]),
        amount: Number.isFinite(amount) ? amount : 0,
        accountId,
        transferToAccountId: type === 'transfer' && transferTo ? transferTo : undefined,
        paymentMethod,
        notes: optional(row[7]),
        tags: str(row[8]).split(';').filter(Boolean),
        importKey: extended ? optional(row[14]) : undefined,
        createdAt: updatedAt,
        updatedAt,
        isDeleted,
        rev: parseRev(row[11]),
        syncStatus: 'synced',
      },
    };
  },
  serialize: (t, ctx) => [
    t.id, t.date, textCell(t.title), t.type, t.categoryId, t.amount,
    textCell(normalizePaymentMethod(t.paymentMethod)), textCell(t.notes), textCell((t.tags || []).join(';')),
    t.updatedAt || t.createdAt || ctx.nowIso, flag(t.isDeleted), parseRev(t.rev),
    t.accountId, t.transferToAccountId || '', textCell(t.importKey), t.id,
  ],
  canonical: (t) => JSON.stringify([
    t.id, t.date, t.title.trim(), t.type, t.categoryId, t.amount, normalizePaymentMethod(t.paymentMethod),
    (t.notes || '').trim(), (t.tags || []).join(';'), t.updatedAt || '', Boolean(t.isDeleted), parseRev(t.rev),
    t.accountId, t.transferToAccountId || '', t.importKey || '',
  ]),
};

export const budgetsTab: TabSpec<Budget> = {
  title: 'Budgets',
  headers: ['ID', 'Category ID', 'Monthly Limit', 'Alert Threshold', 'Updated At', 'Is Deleted', 'Rev'],
  coreColumns: 6,
  parse: (row) => {
    if (row.every(isBlank)) return SKIP;
    const id = str(row[0]);
    if (!id) return invalid('it has no ID');
    const isDeleted = bool(row[5]);
    const monthlyLimit = parseSheetNumber(row[2]);
    if (!isDeleted) {
      if (isBlank(row[1])) return invalid('the category is missing');
      if (!(monthlyLimit > 0)) return invalid('the monthly limit is not a positive number');
    }
    const threshold = parseSheetNumber(row[3]);
    return {
      kind: 'ok',
      item: {
        id,
        categoryId: str(row[1]),
        monthlyLimit: Number.isFinite(monthlyLimit) ? monthlyLimit : 0,
        alertThresholdPercentage: threshold > 0 ? threshold : 80,
        updatedAt: str(row[4]) || LEGACY_TIMESTAMP,
        isDeleted,
        rev: parseRev(row[6]),
        syncStatus: 'synced',
      },
    };
  },
  serialize: (b, ctx) => [
    b.id, b.categoryId, b.monthlyLimit, b.alertThresholdPercentage, b.updatedAt || ctx.nowIso, flag(b.isDeleted), parseRev(b.rev),
  ],
  canonical: (b) => JSON.stringify([
    b.id, b.categoryId, b.monthlyLimit, b.alertThresholdPercentage, b.updatedAt || '', Boolean(b.isDeleted), parseRev(b.rev),
  ]),
};

const FREQUENCIES: RecurringTransaction['frequency'][] = ['daily', 'weekly', 'monthly', 'yearly'];
const REC_CORE = 11;
export const recurringTab: TabSpec<RecurringTransaction> = {
  title: 'Recurring Bills',
  headers: [
    'ID', 'Title', 'Amount', 'Type', 'Category ID', 'Payment Method', 'Frequency', 'Next Due Date', 'Start Date',
    'Active', 'Notes', 'Rev', 'Updated At', 'Is Deleted', 'Account ID', 'Row Check',
  ],
  coreColumns: REC_CORE,
  parse: (row) => {
    if (row.slice(0, REC_CORE).every(isBlank)) return SKIP;
    const id = str(row[0]);
    if (!id) return invalid('it has no ID');
    const isDeleted = bool(row[13]);
    const amount = parseSheetNumber(row[2]);
    const type = str(row[3]).toLowerCase();
    const frequency = FREQUENCIES.find((f) => f === str(row[6]).toLowerCase());
    const nextDueDate = parseSheetDate(row[7]);
    if (!isDeleted) {
      if (!Number.isFinite(amount) || amount < 0) return invalid('the amount is not a number');
      if (type !== 'income' && type !== 'expense' && type !== 'transfer') return invalid('the type is not recognised');
      if (!frequency) return invalid('the frequency is not recognised');
      if (!nextDueDate) return invalid('the next due date is not recognised');
    }
    const due = nextDueDate ?? '1970-01-01';
    const extended = str(row[15]) === id;
    const paymentMethod = normalizePaymentMethod(str(row[5]));
    return {
      kind: 'ok',
      needsRewrite: !extended,
      item: {
        id,
        title: str(row[1]) || 'Recurring Bill',
        amount: Number.isFinite(amount) ? amount : 0,
        type: type === 'income' || type === 'transfer' ? type : 'expense',
        categoryId: str(row[4]),
        paymentMethod,
        accountId: (extended && str(row[14])) || accountIdForLegacyPaymentMethod(paymentMethod),
        frequency: frequency ?? 'monthly',
        nextDueDate: due,
        startDate: parseSheetDate(row[8]) ?? due,
        active: isBlank(row[9]) || bool(row[9]),
        notes: optional(row[10]),
        rev: parseRev(row[11]),
        updatedAt: str(row[12]) || LEGACY_TIMESTAMP,
        isDeleted,
        syncStatus: 'synced',
      },
    };
  },
  serialize: (r, ctx) => [
    r.id, textCell(r.title), r.amount, r.type, r.categoryId, textCell(normalizePaymentMethod(r.paymentMethod)),
    r.frequency, r.nextDueDate, r.startDate || r.nextDueDate, flag(r.active), textCell(r.notes), parseRev(r.rev),
    r.updatedAt || ctx.nowIso, flag(r.isDeleted), r.accountId, r.id,
  ],
  canonical: (r) => JSON.stringify([
    r.id, r.title.trim(), r.amount, r.type, r.categoryId, normalizePaymentMethod(r.paymentMethod), r.frequency,
    r.nextDueDate, r.startDate || r.nextDueDate, Boolean(r.active), (r.notes || '').trim(), r.updatedAt || '',
    Boolean(r.isDeleted), parseRev(r.rev), r.accountId,
  ]),
};

const ACCOUNT_TYPES: AccountType[] = ['bank', 'cash', 'credit_card', 'wallet'];
/**
 * Columns A-D are the balance summary earlier versions kept here, and are display only.
 * The account records start at column E, where an older version never writes.
 */
export const accountsTab: TabSpec<Account> = {
  title: 'Accounts',
  headers: [
    'Wallet / Account', 'Live Balance', 'Currency', 'Last Synced (UTC)', 'ID', 'Name', 'Type', 'Opening Balance',
    'Is Default', 'Is Archived', 'Created At', 'Updated At', 'Is Deleted', 'Rev',
  ],
  coreColumns: 4,
  parse: (row) => {
    if (row.slice(4, 14).every(isBlank)) return SKIP;
    const id = str(row[4]);
    if (!id) return invalid('it has no ID');
    const isDeleted = bool(row[12]);
    const type = ACCOUNT_TYPES.find((t) => t === str(row[6]).toLowerCase());
    const openingBalance = isBlank(row[7]) ? 0 : parseSheetNumber(row[7]);
    if (!isDeleted) {
      if (isBlank(row[5])) return invalid('the account name is missing');
      if (!type) return invalid('the account type is not recognised');
      if (!Number.isFinite(openingBalance)) return invalid('the opening balance is not a number');
    }
    return {
      kind: 'ok',
      item: {
        id,
        name: str(row[5]) || 'Account',
        type: type ?? 'bank',
        openingBalance: Number.isFinite(openingBalance) ? openingBalance : 0,
        isDefault: bool(row[8]),
        isArchived: bool(row[9]),
        createdAt: str(row[10]) || LEGACY_TIMESTAMP,
        updatedAt: str(row[11]) || LEGACY_TIMESTAMP,
        isDeleted,
        rev: parseRev(row[13]),
        syncStatus: 'synced',
      },
    };
  },
  serialize: (a, ctx) => [
    textCell(a.isDeleted ? `${a.name} (deleted)` : a.name), a.isDeleted ? '' : ctx.balances.get(a.id) ?? 0,
    a.isDeleted ? '' : ctx.currencySymbol, ctx.nowIso, a.id, textCell(a.name), a.type, a.openingBalance,
    flag(a.isDefault), flag(a.isArchived), a.createdAt, a.updatedAt, flag(a.isDeleted), parseRev(a.rev),
  ],
  canonical: (a) => JSON.stringify([
    a.id, a.name.trim(), a.type, a.openingBalance, Boolean(a.isDefault), Boolean(a.isArchived), a.updatedAt,
    Boolean(a.isDeleted), parseRev(a.rev),
  ]),
};

const FALLBACK_COLOR = '#64748b';
export const categoriesTab: TabSpec<Category> = {
  title: 'Categories',
  headers: ['ID', 'Name', 'Type', 'Icon', 'Color', 'Is Default', 'Updated At', 'Is Deleted', 'Rev'],
  coreColumns: 9,
  parse: (row) => {
    if (row.every(isBlank)) return SKIP;
    const id = str(row[0]);
    if (!id) return invalid('it has no ID');
    const isDeleted = bool(row[7]);
    const type = str(row[2]).toLowerCase();
    if (!isDeleted) {
      if (isBlank(row[1])) return invalid('the category name is missing');
      if (type !== 'income' && type !== 'expense' && type !== 'both') return invalid('the category type is not recognised');
    }
    const color = str(row[4]);
    return {
      kind: 'ok',
      item: {
        id,
        name: str(row[1]) || 'Category',
        type: type === 'income' || type === 'both' ? type : 'expense',
        icon: str(row[3]) || 'Tag',
        color: /^#[0-9a-f]{6}$/i.test(color) ? color : FALLBACK_COLOR,
        isDefault: bool(row[5]),
        updatedAt: str(row[6]) || LEGACY_TIMESTAMP,
        isDeleted,
        rev: parseRev(row[8]),
        syncStatus: 'synced',
      },
    };
  },
  serialize: (c, ctx) => [
    c.id, textCell(c.name), c.type, c.icon, c.color, flag(c.isDefault), c.updatedAt || ctx.nowIso, flag(c.isDeleted), parseRev(c.rev),
  ],
  canonical: (c) => JSON.stringify([
    c.id, c.name.trim(), c.type, c.icon, c.color, Boolean(c.isDefault), c.updatedAt || '', Boolean(c.isDeleted), parseRev(c.rev),
  ]),
};

export const paymentMethodsTab: TabSpec<PaymentMethodItem> = {
  title: 'PaymentMethods',
  headers: ['ID', 'Label', 'Icon', 'Is Default', 'Updated At', 'Is Deleted', 'Rev'],
  coreColumns: 7,
  parse: (row) => {
    if (row.every(isBlank)) return SKIP;
    const id = str(row[0]);
    if (!id) return invalid('it has no ID');
    const isDeleted = bool(row[5]);
    if (!isDeleted && isBlank(row[1])) return invalid('the label is missing');
    return {
      kind: 'ok',
      item: {
        id,
        label: str(row[1]) || id,
        icon: str(row[2]) || 'Wallet',
        isDefault: bool(row[3]),
        updatedAt: str(row[4]) || LEGACY_TIMESTAMP,
        isDeleted,
        rev: parseRev(row[6]),
        syncStatus: 'synced',
      },
    };
  },
  serialize: (p, ctx) => [
    p.id, textCell(p.label), p.icon, flag(p.isDefault), p.updatedAt || ctx.nowIso, flag(p.isDeleted), parseRev(p.rev),
  ],
  canonical: (p) => JSON.stringify([
    p.id, p.label.trim(), p.icon, Boolean(p.isDefault), p.updatedAt || '', Boolean(p.isDeleted), parseRev(p.rev),
  ]),
};

export const rulesTab: TabSpec<CategoryRule> = {
  title: 'Rules',
  headers: ['ID', 'Pattern', 'Category ID', 'Created At', 'Updated At', 'Is Deleted', 'Rev'],
  coreColumns: 7,
  parse: (row) => {
    if (row.every(isBlank)) return SKIP;
    const id = str(row[0]);
    if (!id) return invalid('it has no ID');
    const isDeleted = bool(row[5]);
    if (!isDeleted && isBlank(row[1])) return invalid('the pattern is missing');
    if (!isDeleted && isBlank(row[2])) return invalid('the category is missing');
    const updatedAt = str(row[4]) || LEGACY_TIMESTAMP;
    return {
      kind: 'ok',
      item: {
        id,
        pattern: str(row[1]),
        categoryId: str(row[2]),
        createdAt: str(row[3]) || updatedAt,
        updatedAt,
        isDeleted,
        rev: parseRev(row[6]),
        syncStatus: 'synced',
      },
    };
  },
  serialize: (r, ctx) => [
    r.id, textCell(r.pattern), r.categoryId, r.createdAt, r.updatedAt || ctx.nowIso, flag(r.isDeleted), parseRev(r.rev),
  ],
  canonical: (r) => JSON.stringify([
    r.id, r.pattern.trim(), r.categoryId, r.updatedAt || '', Boolean(r.isDeleted), parseRev(r.rev),
  ]),
};

export const goalsTab: TabSpec<SavingsGoal> = {
  title: 'Goals',
  headers: [
    'ID', 'Name', 'Target Amount', 'Current Amount', 'Target Date', 'Linked Account ID', 'Created At', 'Updated At',
    'Is Deleted', 'Rev',
  ],
  coreColumns: 10,
  parse: (row) => {
    if (row.every(isBlank)) return SKIP;
    const id = str(row[0]);
    if (!id) return invalid('it has no ID');
    const isDeleted = bool(row[8]);
    const target = parseSheetNumber(row[2]);
    const current = isBlank(row[3]) ? 0 : parseSheetNumber(row[3]);
    const targetDate = parseSheetDate(row[4]);
    if (!isDeleted) {
      if (isBlank(row[1])) return invalid('the goal name is missing');
      if (!(target > 0)) return invalid('the target amount is not a positive number');
      if (!Number.isFinite(current)) return invalid('the current amount is not a number');
      if (!isBlank(row[4]) && !targetDate) return invalid('the target date is not recognised');
    }
    const updatedAt = str(row[7]) || LEGACY_TIMESTAMP;
    return {
      kind: 'ok',
      item: {
        id,
        name: str(row[1]) || 'Goal',
        targetAmount: Number.isFinite(target) ? target : 0,
        currentAmount: Number.isFinite(current) ? current : 0,
        targetDate: targetDate ?? undefined,
        linkedAccountId: optional(row[5]),
        createdAt: str(row[6]) || updatedAt,
        updatedAt,
        isDeleted,
        rev: parseRev(row[9]),
        syncStatus: 'synced',
      },
    };
  },
  serialize: (g) => [
    g.id, textCell(g.name), g.targetAmount, g.currentAmount, g.targetDate || '', g.linkedAccountId || '', g.createdAt,
    g.updatedAt, flag(g.isDeleted), parseRev(g.rev),
  ],
  canonical: (g) => JSON.stringify([
    g.id, g.name.trim(), g.targetAmount, g.currentAmount, g.targetDate || '', g.linkedAccountId || '', g.updatedAt,
    Boolean(g.isDeleted), parseRev(g.rev),
  ]),
};

/** The optional fields of one record. See utils/extras.ts for why they are not extra columns. */
export interface DetailRow {
  id: string; // kind:recordId
  kind: string;
  recordId: string;
  data: string; // JSON
  updatedAt: string;
  isDeleted: boolean;
  rev: number;
}

export function detailRowsFor(data: Pick<SyncDataset, 'transactions' | 'recurring' | 'accounts'>): DetailRow[] {
  const rows = (kind: ExtrasKind, records: (Transaction | RecurringTransaction | Account)[]): DetailRow[] =>
    records
      .filter((r) => extraRevOf(r) > 0)
      .map((r) => {
        const json = extrasJson(r);
        return {
          id: `${kind}:${r.id}`,
          kind,
          recordId: r.id,
          data: json,
          updatedAt: r.updatedAt || LEGACY_TIMESTAMP,
          isDeleted: Boolean(r.isDeleted) || json === '{}',
          rev: extraRevOf(r),
        };
      });
  return [
    ...rows('transaction', data.transactions),
    ...rows('recurring', data.recurring),
    ...rows('account', data.accounts),
  ];
}

/** Copies what the Details tab says onto the matching records. */
export function attachDetails<R extends Transaction | RecurringTransaction | Account>(
  kind: ExtrasKind,
  records: R[],
  details: DetailRow[]
): R[] {
  const byId = new Map(details.filter((d) => d.kind === kind).map((d) => [d.recordId, d]));
  return records.map((r) => {
    const row = byId.get(r.id);
    return row ? withExtras(r, readExtras(kind, JSON.parse(row.data)), row.rev) : r;
  });
}

export const detailsTab: TabSpec<DetailRow> = {
  title: 'Details',
  headers: ['ID', 'Kind', 'Record ID', 'Data', 'Updated At', 'Is Deleted', 'Rev'],
  coreColumns: 7,
  parse: (row) => {
    if (row.every(isBlank)) return SKIP;
    const id = str(row[0]);
    if (!id) return invalid('it has no ID');
    const data = str(row[3]) || '{}';
    try {
      const parsed: unknown = JSON.parse(data);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return invalid('the data is damaged');
    } catch {
      return invalid('the data is damaged');
    }
    return {
      kind: 'ok',
      item: {
        id,
        kind: str(row[1]),
        recordId: str(row[2]),
        data,
        updatedAt: str(row[4]) || LEGACY_TIMESTAMP,
        isDeleted: bool(row[5]),
        rev: parseRev(row[6]),
      },
    };
  },
  serialize: (d) => [d.id, d.kind, textCell(d.recordId), textCell(d.data), d.updatedAt, flag(d.isDeleted), d.rev],
  canonical: (d) => JSON.stringify([d.id, d.data, d.isDeleted, d.rev]),
};

/** Where a receipt image lives. 'local-only' means no copy could be stored outside the device that added it. */
export type ReceiptStorage = 'inline' | 'drive' | 'local-only';

export interface ReceiptRow {
  id: string; // transaction ID
  storage: ReceiptStorage;
  mimeType: string;
  sizeBytes: number;
  ref: string; // data URL (inline) or Drive file ID (drive)
  updatedAt: string;
  isDeleted: boolean;
  rev: number;
}

export function receiptRowFor(tx: Transaction): ReceiptRow | null {
  const rev = receiptRevOf(tx);
  if (rev === 0) return null;
  const isDeleted = Boolean(tx.receiptDeleted || tx.isDeleted);
  const url = tx.receiptUrl ?? '';
  const comma = url.indexOf(',');
  let storage: ReceiptStorage = 'local-only';
  let ref = '';
  if (!isDeleted && tx.receiptDriveId) [storage, ref] = ['drive', tx.receiptDriveId];
  else if (!isDeleted && url && url.length <= MAX_INLINE_RECEIPT_CHARS) [storage, ref] = ['inline', url];
  return {
    id: tx.id,
    storage,
    ref,
    mimeType: /^data:([^;,]+)/.exec(url)?.[1] ?? '',
    sizeBytes: comma > 0 ? Math.floor(((url.length - comma - 1) * 3) / 4) : 0,
    updatedAt: tx.updatedAt || tx.createdAt,
    isDeleted,
    rev,
  };
}

const RECEIPT_STORAGES: ReceiptStorage[] = ['inline', 'drive', 'local-only'];
export const receiptsTab: TabSpec<ReceiptRow> = {
  title: 'Receipts',
  headers: ['Transaction ID', 'Storage', 'MIME Type', 'Size (Bytes)', 'Reference', 'Updated At', 'Is Deleted', 'Rev'],
  coreColumns: 8,
  parse: (row) => {
    if (row.every(isBlank)) return SKIP;
    const id = str(row[0]);
    if (!id) return invalid('it has no transaction ID');
    const isDeleted = bool(row[6]);
    const storage = RECEIPT_STORAGES.find((s) => s === str(row[1]).toLowerCase());
    const ref = str(row[4]);
    if (!isDeleted) {
      if (!storage) return invalid('the receipt storage type is not recognised');
      if (storage === 'inline' && !/^data:image\/[\w.+-]+;base64,/.test(ref)) return invalid('the receipt image is damaged');
      if (storage === 'drive' && !/^[\w-]{10,}$/.test(ref)) return invalid('the Drive reference is damaged');
    }
    return {
      kind: 'ok',
      item: {
        id,
        storage: storage ?? 'local-only',
        mimeType: str(row[2]),
        sizeBytes: parseSheetNumber(row[3]) || 0,
        ref: isDeleted ? '' : ref,
        updatedAt: str(row[5]) || LEGACY_TIMESTAMP,
        isDeleted,
        rev: parseRev(row[7]),
      },
    };
  },
  serialize: (r, ctx) => [
    r.id, r.storage, r.mimeType, r.sizeBytes, r.ref, r.updatedAt || ctx.nowIso, flag(r.isDeleted), r.rev,
  ],
  canonical: (r) => JSON.stringify([r.id, r.storage, r.ref, r.isDeleted, r.rev]),
};

/** Copies what the Receipts tab says onto the matching transactions. */
export function attachReceipts(transactions: Transaction[], receipts: ReceiptRow[]): Transaction[] {
  const byId = new Map(receipts.map((r) => [r.id, r]));
  return transactions.map((tx) => {
    const r = byId.get(tx.id);
    if (!r) return tx;
    return {
      ...tx,
      receiptRev: r.rev,
      receiptDeleted: (r.isDeleted && !tx.isDeleted) || undefined,
      receiptUrl: r.storage === 'inline' && r.ref ? r.ref : undefined,
      receiptDriveId: r.storage === 'drive' && r.ref ? r.ref : undefined,
    };
  });
}

// ── Reading a tab ────────────────────────────────────────────────────────────

export function columnLetter(count: number): string {
  let n = count;
  let letters = '';
  while (n > 0) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/**
 * Compares row 1 with the expected headers. Columns missing from the end mean an older
 * Sheet that can be upgraded; anything else (renamed, moved, inserted or removed columns)
 * means values could land in the wrong field, so nothing is read or written.
 */
function headerNeedsWrite<T extends { id: string }>(spec: TabSpec<T>, header: Cell[], hasData: boolean): boolean {
  const actual = spec.headers.map((_, i) => str(header[i]));
  const firstBlank = actual.findIndex((h) => h === '');
  const present = firstBlank === -1 ? spec.headers.length : firstBlank;
  if (actual.every((h) => h === '')) {
    if (!hasData) return true; // brand-new or emptied tab
    throw new SheetStructureError(
      spec.title,
      `The header row in the "${spec.title}" tab is missing. Restore it (row 1 should start with "${spec.headers[0]}") and sync again.`
    );
  }
  const same = (i: number) => actual[i].toLowerCase() === spec.headers[i].toLowerCase();
  for (let i = 0; i < spec.headers.length; i++) {
    const missingButOptional = i >= present && actual[i] === '' && present >= spec.coreColumns;
    if (same(i) || missingButOptional) continue;
    throw new SheetStructureError(
      spec.title,
      `Column ${columnLetter(i + 1)} in the "${spec.title}" tab should be named "${spec.headers[i]}" but is ` +
        `${actual[i] ? `"${actual[i].slice(0, 40)}"` : 'blank'}. Change it back in Google Sheets and sync again. ` +
        `Your own columns can go after column ${columnLetter(spec.headers.length)}.`
    );
  }
  return present < spec.headers.length;
}

/** Parses one tab. `values` includes the header row. Throws SheetStructureError if the layout changed. */
export function parseTab<T extends { id: string }>(spec: TabSpec<T>, values: Cell[][]): RemoteTab<T> {
  const [header = [], ...rows] = values;
  const result: RemoteTab<T> = {
    items: [],
    rowById: new Map(),
    rewriteIds: new Set(),
    issues: [],
    headerNeedsWrite: headerNeedsWrite(spec, header, rows.some((r) => r?.some((c) => !isBlank(c)))),
  };
  rows.forEach((row, i) => {
    const rowNumber = i + 2;
    const parsed = spec.parse(row ?? []);
    if (parsed.kind === 'skip') return;
    if (parsed.kind === 'invalid') {
      result.issues.push({ tab: spec.title, row: rowNumber, reason: parsed.reason });
      // Remember where the row is, so a device that has a good copy can repair it.
      const id = str((row ?? [])[spec.headers.findIndex((h) => h === 'ID' || h === 'Transaction ID')]);
      if (id && !result.rowById.has(id)) result.rowById.set(id, rowNumber);
      return;
    }
    if (result.rowById.has(parsed.item.id)) {
      result.issues.push({ tab: spec.title, row: rowNumber, reason: 'its ID is used by an earlier row' });
      return;
    }
    result.rowById.set(parsed.item.id, rowNumber);
    result.items.push(parsed.item);
    if (parsed.needsRewrite) result.rewriteIds.add(parsed.item.id);
  });
  return result;
}

export interface TabPlan {
  updates: { row: number; values: Cell[] }[];
  appends: Cell[][];
}

/** Works out the smallest set of row writes that brings a tab up to date. */
export function planTab<T extends { id: string }>(
  spec: TabSpec<T>,
  items: T[],
  remote: RemoteTab<T>,
  ctx: SerializeContext,
  rewriteAll = false
): TabPlan {
  const remoteById = new Map(remote.items.map((item) => [item.id, item]));
  const plan: TabPlan = { updates: [], appends: [] };
  for (const item of items) {
    const row = remote.rowById.get(item.id);
    if (row === undefined) {
      plan.appends.push(spec.serialize(item, ctx));
      continue;
    }
    const current = remoteById.get(item.id);
    const upToDate = current && !remote.rewriteIds.has(item.id) && spec.canonical(current) === spec.canonical(item);
    if (rewriteAll || !upToDate) plan.updates.push({ row, values: spec.serialize(item, ctx) });
  }
  return plan;
}

/** Turns row-level problems into short messages for the user, one per tab. */
export function describeIssues(issues: SheetIssue[]): string[] {
  const byTab = new Map<string, SheetIssue[]>();
  for (const issue of issues) byTab.set(issue.tab, [...(byTab.get(issue.tab) ?? []), issue]);
  return [...byTab].map(([tab, list]) => {
    const rows = list.slice(0, 5).map((i) => i.row).join(', ') + (list.length > 5 ? ', …' : '');
    return (
      `${list.length} row${list.length === 1 ? '' : 's'} in the "${tab}" tab could not be read and ` +
      `${list.length === 1 ? 'was' : 'were'} skipped (row ${rows}: ${list[0].reason}).`
    );
  });
}

/** Changes whenever anything that syncs changes. */
export function computeSyncFingerprint(data: SyncDataset): string {
  const part = <T extends { id: string }>(spec: TabSpec<T>, items: T[]) => items.map(spec.canonical).sort().join('|');
  const receipts = data.transactions.map(receiptRowFor).filter((r): r is ReceiptRow => r !== null);
  return [
    part(transactionsTab, data.transactions),
    part(budgetsTab, data.budgets),
    part(recurringTab, data.recurring),
    part(accountsTab, data.accounts),
    part(categoriesTab, data.categories),
    part(paymentMethodsTab, data.paymentMethods),
    part(rulesTab, data.rules),
    part(goalsTab, data.goals),
    part(receiptsTab, receipts),
    part(detailsTab, detailRowsFor(data)),
  ].join('##');
}
