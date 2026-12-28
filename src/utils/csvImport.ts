import { Account, EntryType, Transaction } from '../types';
import { stripCurrency } from './formatters';
import { alignPaymentMethod, isUsableAccount, touchesAccount } from './accounts';
import { DateOrder, parseFlexibleDate } from './dates';

// ── Reading the file ─────────────────────────────────────────────────────────

function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 40).join('\n').replace(/"[^"]*"/g, '');
  const count = (d: string) => sample.split(d).length - 1;
  return [',', ';', '\t'].reduce((best, d) => (count(d) > count(best) ? d : best), ',');
}

/** Parses CSV text, including quoted commas, doubled quotes and line breaks inside quotes. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.some((c) => c !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    } else if (ch === delimiter) endCell();
    else if (ch === '\n') endRow();
    else if (ch !== '\r') cell += ch;
  }
  endRow();
  return rows;
}

const MONEY_HEADER = /amount|\bamt\b|debit|credit|withdraw|deposit|paid (in|out)|money (in|out)/;
const DATE_HEADER = /\bdate\b|\bdt\b/;

/** Bank statements often start with address and account lines, so look for the real header row. */
export function findHeaderRow(rows: string[][]): number {
  const index = rows.slice(0, 60).findIndex((row) => {
    const cells = row.map((c) => c.toLowerCase()).filter((c) => c !== '' && c.length < 50);
    return cells.length >= 3 && cells.some((c) => DATE_HEADER.test(c)) && cells.some((c) => MONEY_HEADER.test(c));
  });
  return Math.max(index, 0);
}

// ── Columns ──────────────────────────────────────────────────────────────────

/** Column indexes; -1 means the file has no such column. */
export interface ColumnMapping {
  date: number;
  description: number;
  reference: number;
  /** One amount column, optionally signed. */
  amount: number;
  /** Separate columns for money out and money in. */
  debit: number;
  credit: number;
  /** A column saying Dr/Cr or debit/credit for each row. */
  indicator: number;
}

export function detectColumns(headers: string[]): ColumnMapping {
  const names = headers.map((h) => h.toLowerCase().replace(/[_.]+/g, ' ').replace(/\s+/g, ' ').trim());
  const find = (...patterns: RegExp[]): number => {
    for (const p of patterns) {
      const i = names.findIndex((n) => p.test(n));
      if (i !== -1) return i;
    }
    return -1;
  };
  const isMoneyOut = (n: string) => /debit|withdraw|paid out|money out|\bdr\b/.test(n);
  const isMoneyIn = (n: string) => /credit|deposit|paid in|money in|\bcr\b/.test(n);

  const indicator = names.findIndex(
    (n) => (isMoneyOut(n) && isMoneyIn(n) && !/amount|amt/.test(n)) || /^(type|(transaction|txn|tran) type)$/.test(n)
  );
  const money = (test: (n: string) => boolean) =>
    names.findIndex((n, i) => i !== indicator && !/balance/.test(n) && test(n));
  const debit = money((n) => isMoneyOut(n) && !isMoneyIn(n));
  const credit = money((n) => isMoneyIn(n) && !isMoneyOut(n));
  const amount = money((n) => /amount|\bamt\b|^value$|^sum$/.test(n) && isMoneyOut(n) === isMoneyIn(n));
  const description = find(/narration|description|particular|remark/, /details|payee|merchant|title/, /name/);
  const reference = names.findIndex(
    (n, i) => i !== description && /\bref|cheque|chq|\butr\b|(transaction|txn) (id|no)/.test(n)
  );
  return {
    date: find(/^(transaction|txn|tran|posting|post) (date|dt)$/, /^date$/, /^(?!.*value).*\b(date|dt)\b/, /\b(date|dt)\b/),
    description,
    reference,
    // Prefer separate debit/credit columns: they state the direction outright.
    amount: debit !== -1 && credit !== -1 ? -1 : amount,
    debit: amount !== -1 && credit === -1 ? -1 : debit,
    credit: amount !== -1 && debit === -1 ? -1 : credit,
    indicator,
  };
}

export function isMappingComplete(m: ColumnMapping): boolean {
  return m.date >= 0 && m.description >= 0 && (m.amount >= 0 || m.debit >= 0 || m.credit >= 0);
}

// ── Values ───────────────────────────────────────────────────────────────────

const DEBIT_WORD = /^(dr|d|debit|debited|withdrawal|expense|paid|sent)\.?$/i;
const CREDIT_WORD = /^(cr|c|credit|credited|deposit|income|received|refund)\.?$/i;

function typeFromWord(word: string): EntryType | null {
  const w = word.trim();
  if (DEBIT_WORD.test(w)) return 'expense';
  if (CREDIT_WORD.test(w)) return 'income';
  return null;
}

export interface ParsedAmount {
  value: number; // always positive
  sign: '+' | '-' | null;
  marker: EntryType | null; // from a Dr/Cr suffix or prefix
}

/** Understands ₹1,234.50, -500, (500.00), 500-, +200 and 1,000.00 Dr. Null if it is not an amount. */
export function parseAmount(raw: string | undefined): ParsedAmount | null {
  let text = (raw ?? '').trim();
  let marker: EntryType | null = null;
  const word = /^(.*?)\s*\(?\b(dr|cr|debit|credit)\b\.?\)?$/i.exec(text) ?? /^()(dr|cr)\b\.?\s*(.*)$/i.exec(text);
  if (word) {
    marker = typeFromWord(word[2]);
    text = word[3] ?? word[1];
  }
  text = stripCurrency(text).replace(/[,\s]/g, '').replace(/−/g, '-');
  let sign: ParsedAmount['sign'] = null;
  const parenthesised = /^\((.*)\)$/.exec(text);
  if (parenthesised) {
    sign = '-';
    text = parenthesised[1];
  }
  if (/^[+-]/.test(text)) {
    sign = text[0] as '+' | '-';
    text = text.slice(1);
  } else if (/-$/.test(text)) {
    sign = '-';
    text = text.slice(0, -1);
  }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  return { value: parseFloat(text), sign, marker };
}

export function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Banks fill missing references with zeros, which must not count as a match. */
function normalizeReference(value: string): string {
  const ref = value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  return /^0*$/.test(ref) ? '' : ref;
}

// ── Rows ─────────────────────────────────────────────────────────────────────

/** Changes the user made to a row in the preview. */
export interface RowOverride {
  date?: string;
  type?: EntryType;
  include?: boolean;
  categoryId?: string;
  /** Set when the row is a transfer: the other account, or '' until one is chosen. Null turns it back. */
  transferWith?: string | null;
}

export type RowStatus =
  | 'ready'
  | 'duplicate'
  | 'invalid_date'
  | 'invalid_amount'
  | 'needs_type'
  | 'needs_account' // a transfer without its other account
  | 'blank'; // no date and no amount: statement footers and separators

/** Why a row looks like money moving between the user's own accounts. */
export interface TransferHint {
  reason: 'match' | 'keyword';
  otherAccountId: string; // '' when it cannot be told
  /** The other half, already recorded as income or an expense in that account. */
  matchId?: string;
}

export interface CsvRow {
  index: number;
  rawDate: string;
  rawAmount: string;
  date: string | null;
  title: string;
  reference: string;
  amount: number | null;
  /** For a transfer, the direction: 'expense' leaves this account, 'income' arrives in it. */
  type: EntryType | null;
  /** '' uses the default category for the type. */
  categoryId: string;
  transferHint: TransferHint | null;
  /** Null for income and expenses. */
  transferWith: string | null;
  /** The matching half of this transfer is already recorded. */
  isRecordedTransfer: boolean;
  status: RowStatus;
  /** Will be imported. Only ready rows and explicitly included duplicates can be. */
  selected: boolean;
  /** Has a problem the user has neither fixed nor skipped. */
  unresolved: boolean;
}

export interface BuildOptions {
  mapping: ColumnMapping;
  dateOrder: DateOrder;
  accountId: string;
  existing: Transaction[];
  overrides?: Record<number, RowOverride>;
  /** Finds a category from the description, for example with the user's rules. */
  categorize?: (description: string, type: EntryType) => string | undefined;
  /** Needed to suggest transfers. */
  accounts?: Account[];
}

function readMoney(
  row: string[],
  m: ColumnMapping,
  amountsAreSigned: boolean
): { amount: number | null; type: EntryType | null; raw: string } {
  const cell = (i: number) => (i >= 0 ? row[i] ?? '' : '');
  const out = parseAmount(cell(m.debit));
  const into = parseAmount(cell(m.credit));
  // A negative entry in a debit column is a reversal, i.e. money coming back.
  if (out && out.value > 0 && !(into && into.value > 0)) {
    return { amount: out.value, type: out.sign === '-' ? 'income' : 'expense', raw: cell(m.debit) };
  }
  if (into && into.value > 0 && !(out && out.value > 0)) {
    return { amount: into.value, type: into.sign === '-' ? 'expense' : 'income', raw: cell(m.credit) };
  }
  const splitRaw = [cell(m.debit), cell(m.credit)].filter(Boolean).join(' / ');
  if (m.amount < 0) return { amount: null, type: null, raw: splitRaw };

  const raw = cell(m.amount);
  const parsed = parseAmount(raw);
  if (!parsed || parsed.value === 0) return { amount: null, type: null, raw };
  const signType: EntryType | null =
    parsed.sign === '-' ? 'expense' : parsed.sign === '+' || amountsAreSigned ? 'income' : null;
  // Without a marker, a sign, or any negative amount in the file, the direction is unknown.
  return { amount: parsed.value, type: typeFromWord(cell(m.indicator)) ?? parsed.marker ?? signType, raw };
}

/** Identifies a statement row. Stored on the transaction so later edits do not hide a re-import. */
export function importKeyFor(row: Pick<CsvRow, 'date' | 'amount' | 'title' | 'reference'>): string {
  return [row.date, (row.amount ?? 0).toFixed(2), normalizeText(row.title), normalizeReference(row.reference)].join('|');
}

/**
 * Pairs each row with at most one existing transaction in the account. Matching one-to-one
 * means two genuine identical purchases on the same day are both imported the first time,
 * and both recognised the second time.
 */
function findDuplicates(
  rows: CsvRow[],
  existing: Transaction[],
  accountId: string
): { duplicates: Set<number>; recordedTransfers: Set<number> } {
  const known = existing
    .filter((tx) => !tx.isDeleted && touchesAccount(tx, accountId))
    .map((tx) => {
      const [date, amount, text, ref = ''] = (tx.importKey ?? '').split('|');
      const keys = new Set([[tx.date, tx.amount.toFixed(2), normalizeText(tx.title)].join('|')]);
      if (text !== undefined) keys.add([date, amount, text].join('|'));
      const transferKey =
        tx.type === 'transfer' && tx.accountId !== tx.transferToAccountId ? [tx.date, tx.amount.toFixed(2), tx.accountId === accountId ? 'expense' : 'income'].join('|') : '';
      return { keys, ref, refKey: ref && [date, amount, ref].join('|'), transferKey };
    });

  const byRef = new Map<string, number[]>();
  const byText = new Map<string, number[]>();
  const byTransfer = new Map<string, number[]>();
  const index = (map: Map<string, number[]>, key: string, i: number) => map.set(key, [...(map.get(key) ?? []), i]);
  known.forEach((tx, i) => {
    if (tx.refKey) index(byRef, tx.refKey, i);
    for (const key of tx.keys) index(byText, key, i);
    if (tx.transferKey) index(byTransfer, tx.transferKey, i);
  });

  const used = new Set<number>();
  const duplicates = new Set<number>();
  const claim = (row: CsvRow, candidates: number[] | undefined, isMatch: (i: number) => boolean) => {
    const match = candidates?.find((i) => !used.has(i) && isMatch(i));
    if (match === undefined) return;
    used.add(match);
    duplicates.add(row.index);
  };

  const candidates = rows.filter((r) => r.date !== null && r.amount !== null);
  const parts = (row: CsvRow) => importKeyFor(row).split('|');
  for (const row of candidates) {
    const [date, amount, , ref] = parts(row);
    if (ref) claim(row, byRef.get([date, amount, ref].join('|')), () => true);
  }
  for (const row of candidates) {
    if (duplicates.has(row.index)) continue;
    const [date, amount, text, ref] = parts(row);
    // Same text but two different bank references means two different payments.
    claim(row, byText.get([date, amount, text].join('|')), (i) => !ref || !known[i].ref || known[i].ref === ref);
  }
  // The other bank words the same transfer differently, so match it on date, amount and direction.
  const recordedTransfers = new Set<number>();
  for (const row of candidates) {
    if (duplicates.has(row.index) || row.type === null) continue;
    claim(row, byTransfer.get([row.date, row.amount!.toFixed(2), row.type].join('|')), () => true);
    if (duplicates.has(row.index)) recordedTransfers.add(row.index);
  }
  return { duplicates, recordedTransfers };
}

const CARD_PAYMENT =
  /credit ?card\b.*\b(payment|pymt|pmt|bill)|\b(cc|card)[ -]*(bill)?[ -]*(payment|pymt|pmt|pay)\b|\bcred(\.club| club)?\b|payment received.*thank you|autopay.*card/i;
const CASH_WITHDRAWAL = /\batm\b|\bnwd\b|\bawl\b|cash (wdl|withdrawal)/i;
const OWN_TRANSFER = /\b(self|own)[ -]*(transfer|account|a\/c|acct|trf|tfr)|(transfer|trf|tfr) (to|from) (self|own)|\bto self\b/i;

/**
 * Suggests rows that move money between the user's own accounts. A row matches when another account
 * has the same amount on the same day in the opposite direction, or when its text says so. These
 * are only suggestions: the user decides.
 */
export function detectTransfers(
  rows: Pick<CsvRow, 'index' | 'date' | 'amount' | 'type' | 'title'>[],
  accountId: string,
  existing: Transaction[],
  accounts: Account[]
): Map<number, TransferHint> {
  const hints = new Map<number, TransferHint>();
  const others = accounts.filter((a) => isUsableAccount(a) && a.id !== accountId);
  const otherIds = new Set(others.map((a) => a.id));
  const current = accounts.find((a) => a.id === accountId);
  const only = (matching: Account[]) => (matching.length === 1 ? matching[0].id : '');

  const byKey = new Map<string, Transaction[]>();
  const keyOf = (date: string, amount: number, type: string) => `${date}|${amount.toFixed(2)}|${type}`;
  for (const tx of existing) {
    if (tx.isDeleted || tx.type === 'transfer' || !otherIds.has(tx.accountId)) continue;
    const key = keyOf(tx.date, tx.amount, tx.type);
    byKey.set(key, [...(byKey.get(key) ?? []), tx]);
  }

  for (const row of rows) {
    if (row.type === null || row.date === null || row.amount === null) continue;
    const match = byKey.get(keyOf(row.date, row.amount, row.type === 'expense' ? 'income' : 'expense'))?.shift();
    if (match) {
      hints.set(row.index, { reason: 'match', otherAccountId: match.accountId, matchId: match.id });
    } else if (CASH_WITHDRAWAL.test(row.title) && row.type === 'expense') {
      hints.set(row.index, { reason: 'keyword', otherAccountId: only(others.filter((a) => a.type === 'cash')) });
    } else if (CARD_PAYMENT.test(row.title)) {
      // On a card's own statement, the payment comes from a bank
      const wanted = current?.type === 'credit_card' ? 'bank' : 'credit_card';
      hints.set(row.index, { reason: 'keyword', otherAccountId: only(others.filter((a) => a.type === wanted)) });
    } else if (OWN_TRANSFER.test(row.title)) {
      hints.set(row.index, { reason: 'keyword', otherAccountId: only(others) });
    }
  }
  return hints;
}

/** Turns raw CSV rows into preview rows. Nothing is guessed: anything uncertain is flagged. */
export function buildImportRows(dataRows: string[][], options: BuildOptions): CsvRow[] {
  const { mapping: m, dateOrder, overrides = {} } = options;
  const amountsAreSigned =
    m.amount >= 0 && dataRows.some((row) => parseAmount(row[m.amount])?.sign === '-');

  const rows = dataRows.map((row, index): CsvRow => {
    const override = overrides[index] ?? {};
    const rawDate = (row[m.date] ?? '').trim();
    const money = readMoney(row, m, amountsAreSigned);
    return {
      index,
      rawDate,
      rawAmount: money.raw,
      date: (override.date && parseFlexibleDate(override.date, null)) || parseFlexibleDate(rawDate, dateOrder),
      title: (row[m.description] ?? '').replace(/\s+/g, ' ').trim() || 'Imported transaction',
      reference: m.reference >= 0 ? (row[m.reference] ?? '').trim() : '',
      amount: money.amount,
      type: override.type ?? money.type,
      categoryId: '',
      transferHint: null,
      transferWith: override.transferWith ?? null,
      isRecordedTransfer: false,
      status: 'ready',
      selected: false,
      unresolved: false,
    };
  });

  const { duplicates, recordedTransfers } = findDuplicates(rows, options.existing, options.accountId);
  const hints = detectTransfers(
    rows.filter((r) => !duplicates.has(r.index)),
    options.accountId,
    options.existing,
    options.accounts ?? []
  );
  return rows.map((row) => {
    let status: RowStatus = 'ready';
    if (row.amount === null) status = row.date === null ? 'blank' : 'invalid_amount';
    else if (row.date === null) status = 'invalid_date';
    else if (duplicates.has(row.index)) status = 'duplicate';
    if (status === 'ready' && row.type === null) status = 'needs_type';
    // A duplicate the user chooses to import anyway still needs a direction.
    const include = overrides[row.index]?.include;
    if (status === 'duplicate' && include && row.type === null) status = 'needs_type';
    if (status === 'ready' && row.transferWith !== null && (!row.transferWith || row.transferWith === options.accountId)) {
      status = 'needs_account';
    }

    const isProblem = 
      status === 'invalid_date' || status === 'invalid_amount' || status === 'needs_type' || status === 'needs_account';
    return {
      ...row,
      categoryId:
        overrides[row.index]?.categoryId ?? (row.type ? options.categorize?.(row.title, row.type) : undefined) ?? '',
      transferHint: hints.get(row.index) ?? null,
      isRecordedTransfer: recordedTransfers.has(row.index),
      status,
      selected: status === 'ready' ? include !== false : status === 'duplicate' && include === true,
      unresolved: isProblem && include !== false,
    };
  });
}

export interface ImportDefaults {
  accountId: string;
  paymentMethod: string;
  expenseCategoryId: string;
  incomeCategoryId: string;
  fileName: string;
  /** Used to pick a payment method that fits the account a transfer leaves. */
  accounts?: Account[];
}

/** An entry in another account that turns out to be the other half of a transfer. */
export interface TransferConversion {
  id: string;
  changes: Partial<Transaction>;
}

type ReadyRow = CsvRow & { date: string; amount: number; type: EntryType };
const isReady = (row: CsvRow): row is ReadyRow =>
  row.selected && row.date !== null && row.amount !== null && row.type !== null;

/** The recorded half this transfer should join, if the user kept the suggested account. */
const linkedEntry = (row: CsvRow): string | undefined =>
  row.transferWith && row.transferHint?.otherAccountId === row.transferWith ? row.transferHint.matchId : undefined;

function transferFields(row: ReadyRow, defaults: Pick<ImportDefaults, 'accountId' | 'paymentMethod' | 'accounts'>) {
  const [from, to] = row.type === 'expense' ? [defaults.accountId, row.transferWith!] : [row.transferWith!, defaults.accountId];
  return {
    type: 'transfer' as const,
    categoryId: '',
    splits: undefined,
    owed: undefined,
    settles: undefined,
    loan: undefined,
    accountId: from,
    transferToAccountId: to,
    paymentMethod: alignPaymentMethod(defaults.paymentMethod, defaults.accounts?.find((a) => a.id === from)?.type),
  };
}

/** The transactions to add, for the rows that are selected. */
export function toTransactions(rows: CsvRow[], defaults: ImportDefaults): Omit<Transaction, 'id' | 'createdAt'>[] {
  return rows.filter(isReady).flatMap((row) => {
    if (linkedEntry(row)) return []; // see toConversions
    return [
      {
        title: row.title,
        amount: row.amount,
        type: row.type,
        categoryId: row.categoryId || (row.type === 'income' ? defaults.incomeCategoryId : defaults.expenseCategoryId),
        date: row.date,
        accountId: defaults.accountId,
        paymentMethod: defaults.paymentMethod,
        ...(row.transferWith && transferFields(row, defaults)),
        notes: `Imported from ${defaults.fileName}${row.reference ? ` · Ref: ${row.reference}` : ''}`,
        importKey: importKeyFor(row),
      },
    ];
  });
}

/**
 * Selected transfers whose other half is already recorded. That entry becomes the transfer, so the
 * money is not counted once in each account.
 */
export function toConversions(rows: CsvRow[], defaults: ImportDefaults): TransferConversion[] {
  return rows.filter(isReady).flatMap((row) => {
    const id = linkedEntry(row);
    return id ? [{ id, changes: transferFields(row, defaults) }] : [];
  });
}
