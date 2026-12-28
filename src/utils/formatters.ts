import { CURRENCIES, DATE_FORMATS } from '../constants/defaults';
import { Currency, PaymentMethodItem } from '../types';
import { format, isToday, isYesterday, parseISO } from 'date-fns';

/** How each currency groups its digits. */
const LOCALES: Record<string, string> = {
  INR: 'en-IN',
  USD: 'en-US',
  EUR: 'en-IE',
  GBP: 'en-GB',
  JPY: 'ja-JP',
  CAD: 'en-CA',
  AUD: 'en-AU',
  SGD: 'en-SG',
  AED: 'en-AE',
};
export const hasDecimals = (currency: Currency): boolean => currency.code !== 'JPY';

/** "AED 50" has a space that never breaks; "₹50" has none. */
const prefixOf = ({ symbol }: Currency): string => (/[a-z]$/i.test(symbol) ? `${symbol}\u00a0` : symbol);

const MASK = '••••';
let amountsHidden = false;

/** Set from the user's setting before anything is drawn. Only what is displayed changes, never a value or an export. */
export const setAmountsHidden = (hidden: boolean): void => {
  amountsHidden = hidden;
};
export const areAmountsHidden = (): boolean => amountsHidden;

/** An amount for display. While amounts are hidden it is ₹••••, without a sign. */
export const formatCurrency = (amount: number, currency: Currency, showDecimals: boolean = true): string => {
  if (!amountsHidden) return formatCurrencyExact(amount, currency, showDecimals);
  return currency.position === 'suffix' ? `${MASK} ${currency.symbol}` : `${prefixOf(currency)}${MASK}`;
};

/** Never hidden. Only for amounts the user is typing or importing at that moment. */
export const formatCurrencyExact = (amount: number, currency: Currency, showDecimals: boolean = true): string => {
  const absAmount = Math.abs(amount);
  const digits = showDecimals && hasDecimals(currency) ? 2 : 0;
  const formattedNumber = absAmount.toLocaleString(LOCALES[currency.code] ?? 'en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

  const sign = amount < 0 ? '-' : '';
  if (currency.position === 'suffix') {
    return `${sign}${formattedNumber} ${currency.symbol}`;
  }
  return `${sign}${prefixOf(currency)}${formattedNumber}`;
};

// Longest first, so "CA$" is not left as "CA"
const CURRENCY_MARKS = new RegExp(
  [...CURRENCIES.flatMap((c) => [c.symbol, c.code]), 'Rs\\.', 'Rs']
    .sort((a, b) => b.length - a.length)
    .map((mark) => mark.replace('$', '\\$'))
    .join('|'),
  'gi'
);

/** Removes any supported currency symbol or code from an amount written as text. */
export const stripCurrency = (text: string): string => text.replace(CURRENCY_MARKS, '');

let dateFormat = DATE_FORMATS[0];

/** Set from the user's setting before anything is drawn. */
export const setDateFormat = (pattern: string): void => {
  dateFormat = DATE_FORMATS.includes(pattern) ? pattern : DATE_FORMATS[0];
};

/** A YYYY-MM-DD date in the format chosen in Settings. */
export const formatDate = (dateString: string): string => {
  try {
    return format(parseISO(dateString), dateFormat);
  } catch {
    return dateString;
  }
};

/** Like formatDate, but Today and Yesterday are named. */
export const formatDateDisplay = (dateString: string): string => {
  try {
    const date = parseISO(dateString);
    if (isToday(date)) return 'Today';
    if (isYesterday(date)) return 'Yesterday';
    return formatDate(dateString);
  } catch {
    return dateString;
  }
};

export const formatPercentage = (value: number): string => {
  return `${Math.round(value)}%`;
};

/**
 * Canonical payment method ID. Blank values become 'UPI' (the original default) and
 * 'upi' / 'cash' get their built-in spelling; every other method is kept as it is.
 */
export const normalizePaymentMethod = (pm?: string | null): string => {
  const clean = String(pm ?? '').trim();
  const lower = clean.toLowerCase();
  if (!clean || lower === 'upi') return 'UPI';
  if (lower === 'cash') return 'Cash';
  return clean;
};

/** Human-readable name for a payment method ID, including deleted and legacy methods. */
export const paymentMethodLabel = (pm: string, methods: PaymentMethodItem[]): string => {
  const id = normalizePaymentMethod(pm);
  const match = methods.find((m) => m.id === id);
  if (match) return match.label;
  return id.startsWith('pm_') ? 'Other' : id.replace(/_/g, ' ');
};

/** Rounds away floating-point noise such as 0.30000000000000004. */
export const roundMoney = (value: number): number => {
  const rounded = Math.round((value + Number.EPSILON * Math.sign(value)) * 100) / 100;
  return rounded === 0 ? 0 : rounded;
};
