import { EntryType, Transaction } from '../types';
import { touchesAccount } from './accounts';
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
  text = text.replace(/₹|\brs\b\.?|\binr\b/gi, '').replace(/[,\s]/g, '').replace(/−/g, '-');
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
}

export type RowStatus =
  | 'ready'
  | 'duplicate'
  | 'invalid_date'
  | 'invalid_amount'
  | 'needs_type'
  | 'blank'; // no date and no amount: statement footers and separators

export interface CsvRow {
  index: number;
  rawDate: string;
  rawAmount: string;
  date: string | null;
  title: string;
  reference: string;
  amount: number | null;
  type: EntryType | null;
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
function findDuplicates(rows: CsvRow[], existing: Transaction[], accountId: string): Set<number> {
  const known = existing
    .filter((tx) => !tx.isDeleted && touchesAccount(tx, accountId))
    .map((tx) => {
      const [date, amount, text, ref = ''] = (tx.importKey ?? '').split('|');
      const keys = new Set([[tx.date, tx.amount.toFixed(2), normalizeText(tx.title)].join('|')]);
      if (text !== undefined) keys.add([date, amount, text].join('|'));
      return { keys, ref, refKey: ref && [date, amount, ref].join('|') };
    });

  const byRef = new Map<string, number[]>();
  const byText = new Map<string, number[]>();
  const index = (map: Map<string, number[]>, key: string, i: number) => map.set(key, [...(map.get(key) ?? []), i]);
  known.forEach((tx, i) => {
    if (tx.refKey) index(byRef, tx.refKey, i);
    for (const key of tx.keys) index(byText, key, i);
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
  return duplicates;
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
      status: 'ready',
      selected: false,
      unresolved: false,
    };
  });

  const duplicates = findDuplicates(rows, options.existing, options.accountId);
  return rows.map((row) => {
    let status: RowStatus = 'ready';
    if (row.amount === null) status = row.date === null ? 'blank' : 'invalid_amount';
    else if (row.date === null) status = 'invalid_date';
    else if (duplicates.has(row.index)) status = 'duplicate';
    if (status === 'ready' && row.type === null) status = 'needs_type';
    // A duplicate the user chooses to import anyway still needs a direction.
    const include = overrides[row.index]?.include;
    if (status === 'duplicate' && include && row.type === null) status = 'needs_type';

    const isProblem = status === 'invalid_date' || status === 'invalid_amount' || status === 'needs_type';
    return {
      ...row,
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
}

/** The transactions to add, for the rows that are selected. */
export function toTransactions(rows: CsvRow[], defaults: ImportDefaults): Omit<Transaction, 'id' | 'createdAt'>[] {
  return rows.flatMap((row) => {
    if (!row.selected || row.date === null || row.amount === null || row.type === null) return [];
    return [
      {
        title: row.title,
        amount: row.amount,
        type: row.type,
        categoryId: row.type === 'income' ? defaults.incomeCategoryId : defaults.expenseCategoryId,
        date: row.date,
        accountId: defaults.accountId,
        paymentMethod: defaults.paymentMethod,
        notes: `Imported from ${defaults.fileName}${row.reference ? ` · Ref: ${row.reference}` : ''}`,
        importKey: importKeyFor(row),
      },
    ];
  });
}
