export type DateOrder = 'DMY' | 'MDY';

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

/** Builds YYYY-MM-DD, or returns null when the parts are not a real calendar date. */
export function toIsoDate(year: number, month: number, day: number): string | null {
  const y = year < 100 ? 2000 + year : year;
  if (y < 1970 || y > 2100) return null;
  const d = new Date(Date.UTC(y, month - 1, day));
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return Boolean(m && toIsoDate(+m[1], +m[2], +m[3]));
}

function monthFromName(name: string): number {
  const n = name.toLowerCase();
  return n.length < 3 ? 0 : MONTHS.findIndex((m) => m.startsWith(n)) + 1;
}

const NUMERIC_DATE = /^(\d{1,2})\s*[/\-. ]\s*(\d{1,2})\s*[/\-. ]\s*(\d{4}|\d{2})$/;

function stripTime(raw: string): string {
  return raw.trim().replace(/[\sT,]+\d{1,2}:\d{2}.*$/i, '').trim();
}

/**
 * Parses the date formats seen in bank statements and spreadsheets. Never guesses:
 * returns null for anything unrecognised, and, when `order` is null, for numeric
 * dates such as 05/11/2026 that could be read either way.
 */
export function parseFlexibleDate(raw: string, order: DateOrder | null): string | null {
  const text = stripTime(raw);
  if (!text) return null;

  let m = /^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/.exec(text);
  if (m) return toIsoDate(+m[1], +m[2], +m[3]);

  m = /^((?:19|20)\d{2})(\d{2})(\d{2})$/.exec(text);
  if (m) return toIsoDate(+m[1], +m[2], +m[3]);

  m = NUMERIC_DATE.exec(text);
  if (m) {
    const [a, b, year] = [+m[1], +m[2], +m[3]];
    const asDmy = toIsoDate(year, b, a);
    const asMdy = toIsoDate(year, a, b);
    if (order === 'DMY') return asDmy;
    if (order === 'MDY') return asMdy;
    if (asDmy && asMdy && asDmy !== asMdy) return null;
    return asDmy ?? asMdy;
  }

  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s\-/.]*([a-z]+)[\s\-/.,]*(\d{4}|\d{2})$/i.exec(text);
  if (m) return toIsoDate(+m[3], monthFromName(m[2]), +m[1]);

  m = /^([a-z]+)[\s\-/.]*(\d{1,2})(?:st|nd|rd|th)?[\s\-/.,]+(\d{4}|\d{2})$/i.exec(text);
  if (m) return toIsoDate(+m[3], monthFromName(m[1]), +m[2]);

  return null;
}

/**
 * Works out whether a column of numeric dates is day-first or month-first.
 * `ambiguous` means no value proved it either way, so the day-first default is an assumption.
 */
export function detectDateOrder(values: string[]): { order: DateOrder; ambiguous: boolean } {
  let numeric = 0;
  let dmy = 0;
  let mdy = 0;
  for (const value of values) {
    const m = NUMERIC_DATE.exec(stripTime(value));
    if (!m) continue;
    numeric++;
    if (+m[1] > 12) dmy++;
    else if (+m[2] > 12) mdy++;
  }
  return { order: mdy > dmy ? 'MDY' : 'DMY', ambiguous: numeric > 0 && dmy === 0 && mdy === 0 };
}
