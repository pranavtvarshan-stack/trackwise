import { Account, Budget, Category, PaymentMethodItem, Transaction, UserSettings } from '../types';
import { format } from 'date-fns';
import { paymentMethodLabel, roundMoney } from './formatters';
import { isOverall } from './budgets';
import { validSplits } from './shares';
import { ACCOUNT_TYPE_LABELS } from './accounts';
import { CURRENCIES, DATE_FORMATS } from '../constants/defaults';

// Financial data lives in IndexedDB (idbStorage.ts). Only settings are kept here.
const SETTINGS_KEY = 'trackwise_settings_v1';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  currency: CURRENCIES[0], // INR (₹) default
  theme: 'light',
  showDecimals: true,
  dateFormat: DATE_FORMATS[0],
};

/** Settings from storage or a backup, with a currency and date format this version knows. */
export const cleanSettings = (settings: UserSettings): UserSettings => ({
  ...settings,
  currency: CURRENCIES.find((c) => c.code === settings.currency?.code) ?? CURRENCIES[0],
  dateFormat: DATE_FORMATS.includes(settings.dateFormat) ? settings.dateFormat : DATE_FORMATS[0],
});

export const getStoredSettings = (): UserSettings => {
  const data = localStorage.getItem(SETTINGS_KEY);
  if (!data) return DEFAULT_USER_SETTINGS;
  try {
    return cleanSettings({ ...DEFAULT_USER_SETTINGS, ...JSON.parse(data) });
  } catch {
    return DEFAULT_USER_SETTINGS;
  }
};

export const saveSettings = (settings: UserSettings): void => {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
};

export interface ExportTransactionsOptions {
  categories: Category[];
  paymentMethods: PaymentMethodItem[];
  accounts: Account[];
  budgets: Budget[];
  accountBalances: Map<string, number>;
  totalBalance: number;
  periodName: string;
  dateRangeDescription: string;
  currencySymbol: string;
}

const csvRow = (cells: (string | number)[]): string =>
  cells.map((c) => (typeof c === 'number' ? c : `"${c.replace(/"/g, '""')}"`)).join(',');

/** Multi-section CSV: ledger, expenses by account, budgets and account balances. */
export const exportTransactionsAsCSV = (transactions: Transaction[], options: ExportTransactionsOptions): string => {
  const sym = options.currencySymbol;
  const nowFormatted = format(new Date(), 'yyyy-MM-dd HH:mm:ss');
  const categoryNames = new Map(options.categories.map((c) => [c.id, c.name]));
  const accountNames = new Map(options.accounts.map((a) => [a.id, a.name]));
  const categoryName = (id: string) => categoryNames.get(id) || 'Uncategorized';
  const accountName = (id?: string) => (id ? accountNames.get(id) || 'Unknown account' : '');

  const lines: string[] = [
    csvRow(['=== TRACKWISE FINANCIAL EXPORT ===']),
    csvRow(['Export Period', options.periodName]),
    csvRow(['Period Date Range', options.dateRangeDescription]),
    csvRow(['Total Transactions', String(transactions.length)]),
    csvRow(['Exported On', nowFormatted]),
    csvRow(['Currency', sym]),
    '""',
    csvRow(['=== TRANSACTIONS ===']),
    csvRow([
      'ID', 'Date', 'Title', 'Type', 'Category', `Amount (${sym})`, 'Account', 'Transfer To',
      'Payment Method', 'Notes', 'Tags', 'Updated At', 'Split', 'Owed By Others',
    ]),
  ];
  for (const t of transactions) {
    const isTransfer = t.type === 'transfer';
    lines.push(csvRow([
      t.id, t.date, t.title, t.type, isTransfer ? '' : categoryName(t.categoryId), t.amount,
      accountName(t.accountId), isTransfer ? accountName(t.transferToAccountId) : '',
      isTransfer ? '' : paymentMethodLabel(t.paymentMethod, options.paymentMethods),
      t.notes || '', (t.tags || []).join(';'), t.updatedAt || t.createdAt || '',
      (validSplits(t) ?? []).map((p) => `${categoryName(p.categoryId)}: ${p.amount}`).join('; '),
      t.type === 'expense' ? (t.owed ?? []).map((s) => `${s.person}: ${s.amount}`).join('; ') : '',
    ]));
  }

  for (const account of options.accounts) {
    const expenses = transactions.filter((t) => t.type === 'expense' && t.accountId === account.id);
    if (expenses.length === 0) continue;
    lines.push('""', csvRow([`=== EXPENSES: ${account.name.toUpperCase()} ===`]));
    lines.push(csvRow(['ID', 'Date', 'Title', 'Category', `Amount (${sym})`, 'Notes', 'Tags', 'Updated At']));
    for (const t of expenses) {
      lines.push(csvRow([
        t.id, t.date, t.title, categoryName(t.categoryId), t.amount, t.notes || '', (t.tags || []).join(';'),
        t.updatedAt || t.createdAt || '',
      ]));
    }
    lines.push(csvRow(['', '', 'TOTAL', '', roundMoney(expenses.reduce((sum, t) => sum + t.amount, 0)), '', '', '']));
  }

  lines.push('""', csvRow(['=== BUDGETS ===']));
  lines.push(csvRow(['ID', 'Category', `Monthly Limit (${sym})`, 'Alert Threshold (%)', 'Updated At']));
  for (const b of options.budgets) {
    lines.push(csvRow([b.id, isOverall(b) ? 'Overall monthly cap' : categoryName(b.categoryId), b.monthlyLimit, `${b.alertThresholdPercentage}%`, b.updatedAt || '']));
  }

  lines.push('""', csvRow(['=== ACCOUNTS ===']));
  lines.push(csvRow(['Account', 'Type', `Opening Balance (${sym})`, `Live Balance (${sym})`, 'As Of']));
  for (const a of options.accounts) {
    lines.push(csvRow([a.name, ACCOUNT_TYPE_LABELS[a.type], a.openingBalance, options.accountBalances.get(a.id) ?? 0, nowFormatted]));
  }
  lines.push(csvRow(['Total Balance', '', '', options.totalBalance, nowFormatted]));

  return lines.join('\n');
};
