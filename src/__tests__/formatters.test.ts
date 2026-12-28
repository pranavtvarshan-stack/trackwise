import { afterEach, describe, expect, it } from 'vitest';
import { CURRENCIES } from '../constants/defaults';
import { formatAxisAmount } from '../components/common/chartTheme';
import { parseSheetNumber } from '../services/sheets/schema';
import { parseAmount } from '../utils/csvImport';
import { formatCurrency, formatCurrencyExact, formatDate, formatDateDisplay, setAmountsHidden, setDateFormat } from '../utils/formatters';
import { parseQuickEntry } from '../utils/quickEntryParser';
import { cleanSettings, DEFAULT_USER_SETTINGS } from '../utils/storage';
import { makeAccount } from './helpers';

afterEach(() => {
  setAmountsHidden(false);
  setDateFormat('MMM dd, yyyy');
});

const currency = (code: string) => CURRENCIES.find((c) => c.code === code)!;

describe('hide amounts', () => {
  const inr = CURRENCIES[0];
  it('masks displayed amounts, their sign and chart axes', () => {
    expect(formatCurrency(-1234.5, inr)).toBe('-₹1,234.50');
    setAmountsHidden(true);
    expect(formatCurrency(-1234.5, inr)).toBe('₹••••');
    expect(formatCurrency(0, inr, false)).toBe('₹••••');
    expect(formatCurrency(5, { ...inr, position: 'suffix' })).toBe('•••• ₹');
    expect(formatAxisAmount(2500)).toBe('••');
  });
  it('leaves amounts being typed alone', () => {
    setAmountsHidden(true);
    expect(formatCurrencyExact(1234.5, inr)).toBe('₹1,234.50');
  });
});

describe('currencies', () => {
  it.each([
    ['INR', '₹12,34,567.50'], ['USD', '$1,234,567.50'], ['EUR', '€1,234,567.50'], ['GBP', '£1,234,567.50'], ['JPY', '¥1,234,568'],
    ['CAD', 'CA$1,234,567.50'], ['AUD', 'A$1,234,567.50'], ['SGD', 'S$1,234,567.50'], ['AED', 'AED\u00a01,234,567.50'],
  ])('%s', (code, text) => {
    expect(CURRENCIES).toHaveLength(9);
    expect(formatCurrency(1234567.5, currency(code))).toBe(text);
    // What is shown can be read back from a sheet or a statement
    const value = code === 'JPY' ? 1234568 : 1234567.5;
    expect(parseSheetNumber(text)).toBe(value);
    expect(parseAmount(text)?.value).toBe(value);
  });
  it('uses lakhs and crores only for rupees', () => {
    expect([formatAxisAmount(2500000), formatAxisAmount(2500000, 'USD'), formatAxisAmount(2500, 'EUR')]).toEqual(['25L', '2.5M', '2.5k']);
  });
  it('still reads rupee amounts, and rejects other text', () => {
    expect(['Rs. 500', 'Rs500', 'INR 1,000.00 Dr', '(₹20)'].map((t) => parseAmount(t)?.value)).toEqual([500, 500, 1000, 20]);
    expect(parseAmount('Total')).toBeNull();
  });
  it('reads quick entries in the chosen currency', () => {
    const read = (text: string, code: string) =>
      parseQuickEntry(text, { accounts: [makeAccount('hdfc', { isDefault: true })], categories: [], rules: [], accountId: 'hdfc', today: '2026-12-29', currency: currency(code) });
    expect(read('$12.50 coffee', 'USD')).toMatchObject({ amount: 12.5, title: 'Coffee' });
    expect(read('coffee 4€', 'EUR')).toMatchObject({ amount: 4, title: 'Coffee' });
    expect(read('AED 50 taxi', 'AED')).toMatchObject({ amount: 50, title: 'Taxi' });
    expect(read('$8 lunch', 'CAD')).toMatchObject({ amount: 8, title: 'Lunch' });
    expect(read('250 swiggy', 'INR')).toMatchObject({ amount: 250, title: 'Swiggy' });
  });
});

describe('settings', () => {
  it('formats dates as chosen', () => {
    expect(formatDate('2026-03-05')).toBe('Mar 05, 2026');
    setDateFormat('dd/MM/yyyy');
    expect(formatDateDisplay('2026-03-05')).toBe('05/03/2026');
    setDateFormat('nonsense');
    expect(formatDate('2026-03-05')).toBe('Mar 05, 2026');
    expect(formatDate('not a date')).toBe('not a date');
  });
  it('keeps only known currencies and date formats', () => {
    const stored = { ...DEFAULT_USER_SETTINGS, currency: { ...currency('USD'), symbol: '?' }, dateFormat: 'yyyy-MM-dd' };
    expect(cleanSettings(stored)).toMatchObject({ currency: currency('USD'), dateFormat: 'yyyy-MM-dd' });
    const odd = { ...DEFAULT_USER_SETTINGS, currency: { ...currency('USD'), code: 'XYZ' }, dateFormat: 'x' };
    expect(cleanSettings(odd)).toMatchObject({ currency: currency('INR'), dateFormat: 'MMM dd, yyyy' });
  });
});
