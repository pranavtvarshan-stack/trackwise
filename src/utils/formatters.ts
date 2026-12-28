import { Currency, PaymentMethodItem } from '../types';
import { format, isToday, isYesterday, parseISO } from 'date-fns';

export const formatCurrency = (amount: number, currency: Currency, showDecimals: boolean = true): string => {
  const absAmount = Math.abs(amount);
  const locale = currency.code === 'INR' ? 'en-IN' : 'en-US';
  const formattedNumber = absAmount.toLocaleString(locale, {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });

  const sign = amount < 0 ? '-' : '';
  if (currency.position === 'suffix') {
    return `${sign}${formattedNumber} ${currency.symbol}`;
  }
  return `${sign}${currency.symbol}${formattedNumber}`;
};

export const formatDateDisplay = (dateString: string): string => {
  try {
    const date = parseISO(dateString);
    if (isToday(date)) return 'Today';
    if (isYesterday(date)) return 'Yesterday';
    return format(date, 'MMM dd, yyyy');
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
