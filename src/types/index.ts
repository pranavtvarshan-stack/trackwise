/** Money entering or leaving the user's finances. Used by categories, budgets and recurring items. */
export type EntryType = 'expense' | 'income';

/** A ledger entry. A 'transfer' moves money between two of the user's own accounts. */
export type TransactionType = EntryType | 'transfer';

/** Bookkeeping shared by every record that syncs to Google Sheets. */
export interface SyncMeta {
  updatedAt?: string;
  isDeleted?: boolean;
  rev?: number;
  syncStatus?: 'pending' | 'synced';
}

export type AccountType = 'bank' | 'cash' | 'credit_card' | 'wallet';

export interface Account extends SyncMeta {
  id: string;
  name: string;
  type: AccountType;
  openingBalance: number; // negative for money owed, e.g. on a credit card
  isDefault: boolean;
  isArchived?: boolean; // hidden from pickers; still counted in the combined total
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export interface PaymentMethodItem extends SyncMeta {
  id: string;
  label: string;
  icon: string;
  isDefault?: boolean;
}

/** ID of a PaymentMethodItem ('UPI' and 'Cash' are built in). */
export type PaymentMethod = string;

export interface Category extends SyncMeta {
  id: string;
  name: string;
  icon: string;
  color: string;
  type: EntryType | 'both';
  isDefault?: boolean;
}

export interface Transaction {
  id: string;
  title: string;
  amount: number;
  type: TransactionType;
  categoryId: string; // empty for transfers
  date: string; // YYYY-MM-DD
  accountId: string; // for a transfer, the account the money leaves
  transferToAccountId?: string; // only when type === 'transfer'
  paymentMethod: PaymentMethod;
  notes?: string;
  receiptUrl?: string; // data URL, held on this device
  receiptRev?: number; // bumped whenever the receipt is added, replaced or removed
  receiptDeleted?: boolean;
  receiptDriveId?: string; // Drive copy created by TrackWise
  importKey?: string; // identifies the statement row this was imported from
  tags?: string[];
  recurringId?: string;
  createdAt: string;
  updatedAt?: string;
  isDeleted?: boolean;
  rev?: number;
  syncStatus?: 'pending' | 'synced';
}

export interface Budget {
  id: string;
  categoryId: string;
  monthlyLimit: number;
  alertThresholdPercentage: number; // e.g. 80
  updatedAt?: string;
  isDeleted?: boolean;
  rev?: number;
  syncStatus?: 'pending' | 'synced';
}

export interface GoogleUser {
  id: string;
  name: string;
  email: string;
  picture: string;
}

export type SyncState = 'idle' | 'syncing' | 'synced' | 'error' | 'token_expired';

export interface GoogleSyncInfo {
  spreadsheetId: string | null;
  spreadsheetUrl: string | null;
  lastSyncedAt: string | null;
  syncState: SyncState;
  pendingCount: number;
  errorMessage?: string;
  /** Non-blocking problems found in the Sheet during the last sync. */
  warnings?: string[];
}

export interface RecurringTransaction {
  id: string;
  title: string;
  amount: number;
  type: EntryType;
  categoryId: string;
  accountId: string;
  paymentMethod: PaymentMethod;
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  nextDueDate: string; // YYYY-MM-DD
  startDate: string;
  active: boolean;
  notes?: string;
  updatedAt?: string;
  isDeleted?: boolean;
  rev?: number;
  syncStatus?: 'pending' | 'synced';
}

/** Everything that belongs to one user. Collections include soft-deleted tombstones. */
export interface SyncDataset {
  transactions: Transaction[];
  budgets: Budget[];
  recurring: RecurringTransaction[];
  accounts: Account[];
  categories: Category[];
  paymentMethods: PaymentMethodItem[];
}

export interface SyncResult {
  success: boolean;
  /** Signed-in user the result belongs to, so it is never applied to someone else's data. */
  namespace?: string;
  merged?: SyncDataset;
  /** True when the merged data differs from what this device sent. */
  changed?: boolean;
}

export interface Currency {
  code: string;
  symbol: string;
  name: string;
  position: 'prefix' | 'suffix';
}

export interface UserSettings {
  currency: Currency;
  theme: 'light' | 'dark' | 'system';
  showDecimals: boolean;
  dateFormat: string;
}

export type DateRangePreset = 
  | 'all' 
  | 'this_month' 
  | 'last_month' 
  | 'last_30_days' 
  | 'this_year' 
  | 'custom';

export interface FilterState {
  dateRange: DateRangePreset;
  customStartDate?: string;
  customEndDate?: string;
  categoryId: string;
  accountId: string; // 'all' or an account ID
  paymentMethod: string;
  type: 'all' | TransactionType;
  searchQuery: string;
  sortBy: 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';
}

