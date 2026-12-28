/** Money entering or leaving the user's finances. Used by categories and budgets. */
export type EntryType = 'expense' | 'income';

/** A ledger entry. A 'transfer' moves money between two of the user's own accounts. */
export type TransactionType = EntryType | 'transfer';

/** Bookkeeping shared by every record that syncs to Google Sheets. */
export interface SyncMeta {
  updatedAt?: string;
  isDeleted?: boolean;
  rev?: number;
  syncStatus?: 'pending' | 'synced';
  /** Version of the optional fields kept in the Details tab. See utils/extras.ts. */
  extraRev?: number;
}

export type AccountType = 'bank' | 'cash' | 'credit_card' | 'wallet';

export interface Account extends SyncMeta {
  id: string;
  name: string;
  type: AccountType;
  openingBalance: number; // negative for money owed, e.g. on a credit card
  isDefault: boolean;
  isArchived?: boolean; // hidden from pickers; still counted in the combined total
  creditLimit?: number; // these four are for credit cards
  statementDay?: number; // 1-31
  dueDay?: number; // 1-31
  interestRate?: number; // percent a year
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

/** "Descriptions that match this pattern go in this category." */
export interface CategoryRule extends SyncMeta {
  id: string;
  pattern: string; // keywords separated by "|", or a regular expression
  categoryId: string;
  createdAt: string; // ISO
}

/** Part of a transaction that belongs to one category. */
export interface SplitPart {
  categoryId: string;
  amount: number;
}

/** Part of an expense that someone else will pay back. */
export interface OwedShare {
  id: string;
  person: string;
  amount: number;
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
  splits?: SplitPart[]; // used only while they add up to the amount
  owed?: OwedShare[]; // expenses only
  settles?: string; // ID of the OwedShare this money pays back, so it is not income
  loan?: string; // person: income borrowed from them, or an expense that repays them. See utils/loans.ts
  goalId?: string; // SavingsGoal this puts money into, or an expense paid from it. See utils/goals.ts
  goalOut?: boolean; // a transfer that takes money out of the goal instead
  extraRev?: number;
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
  /** How much of Google's size limit the Sheet uses, 0 to 100. Known after a sync. */
  sheetPercentFull?: number;
}

/** Cycles skipped in a row. It stops applying once the due date moves on. */
export interface SkippedCycles {
  from: string; // the due date before skipping, for undo
  to: string; // the due date after it
  cycles: number;
}

export interface RecurringTransaction {
  id: string;
  title: string;
  amount: number;
  type: TransactionType;
  categoryId: string; // empty for transfers
  accountId: string;
  transferToAccountId?: string; // only when type === 'transfer'
  skip?: SkippedCycles;
  billDay?: number; // the real due day (29 to 31) while the due date is in a shorter month
  endDate?: string; // YYYY-MM-DD, the last day a payment can be due
  paymentsLeft?: number; // counts down to 0; used instead of endDate
  extraRev?: number;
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

export interface SavingsGoal extends SyncMeta {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number; // saved before the first contribution; the rest comes from transactions
  targetDate?: string; // YYYY-MM-DD
  linkedAccountId?: string; // where currentAmount is, and where new savings go by default
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

/** Everything that belongs to one user. Collections include soft-deleted tombstones. */
export interface SyncDataset {
  transactions: Transaction[];
  budgets: Budget[];
  recurring: RecurringTransaction[];
  accounts: Account[];
  categories: Category[];
  paymentMethods: PaymentMethodItem[];
  rules: CategoryRule[];
  goals: SavingsGoal[];
}

export interface SyncResult {
  success: boolean;
  /** It failed for a reason that passes, such as no connection. */
  canRetry?: boolean;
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
  hideAmounts?: boolean; // shows ₹•••• instead of amounts, on this device only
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
  minAmount?: number;
  maxAmount?: number;
  receipt: 'all' | 'with' | 'without';
  searchQuery: string;
  sortBy: 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';
}

