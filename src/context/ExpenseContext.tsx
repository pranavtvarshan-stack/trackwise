import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  Account,
  Transaction, 
  Category, 
  CategoryRule,
  Budget, 
  RecurringTransaction, 
  SavingsGoal,
  UserSettings, 
  FilterState,
  PaymentMethodItem,
  SyncDataset,
  SyncMeta
} from '../types';
import { cleanSettings, getStoredSettings, saveSettings } from '../utils/storage';
import { DB_BLOCKED_EVENT, GUEST_NAMESPACE, loadUserDataset, saveCollection } from '../utils/idbStorage';
import { createBackup, downloadJson, restoreBackup } from '../utils/backup';
import { readLastBackup, saveLastBackup } from '../utils/backupReminder';
import {
  bump,
  computeAccountBalances,
  computeTotals,
  defaultPaymentMethodFor,
  deleteAccountAndReassign,
  filterByAccount,
  getDefaultAccount,
  isUsableAccount,
  moveTransactions,
  resetOpeningBalances,
  resolveOrphanAccounts,
  setDefaultAccount as withDefaultAccount,
  sortAccounts,
  sumBalances
} from '../utils/accounts';
import { TransferConversion } from '../utils/csvImport';
import { addTag, changeCategory, restoreDeleted, softDelete } from '../utils/bulkActions';
import { DEFAULT_CATEGORIES, DEFAULT_PAYMENT_METHODS } from '../constants/defaults';
import { mergeEntityCollections, mergeTransactions, receiptRevOf } from '../services/sheets/merge';
import { useGoogleAuth } from './GoogleAuthContext';
import { 
  startOfMonth, 
  endOfMonth, 
  subMonths, 
  startOfYear, 
  endOfYear, 
  subDays, 
  parseISO, 
  isWithinInterval,
  format
} from 'date-fns';
import { setAmountsHidden, setDateFormat, normalizePaymentMethod, roundMoney } from '../utils/formatters';
import { ADJUSTMENT_CATEGORY, adjustmentTransaction, CARD_FEES_CATEGORY } from '../utils/reconcile';
import { isOverall, OVERALL_BUDGET_ID, OVERALL_CATEGORY } from '../utils/budgets';
import { matchesAmountAndReceipt } from '../utils/filters';
import { inCategory, paybackId, resolvePaybacks, Settlement, spendByCategory } from '../utils/shares';
import { logCycles } from '../utils/recurring';
import { GoalBalance, goalBalances, goalTransfer, reservedByAccount } from '../utils/goals';

type AccountDetails = Pick<Account, 'name' | 'type' | 'openingBalance' | 'creditLimit' | 'statementDay' | 'dueDay' | 'interestRate'>;

type GoalDetails = Pick<SavingsGoal, 'name' | 'targetAmount' | 'currentAmount' | 'targetDate' | 'linkedAccountId'>;

interface ExpenseContextType {
  // Active State (excludes soft-deleted tombstones for all UI views & calculations)
  transactions: Transaction[];
  categories: Category[];
  paymentMethods: PaymentMethodItem[];
  rules: CategoryRule[];
  budgets: Budget[]; // one per category; see overallBudget for the cap on everything
  overallBudget: Budget | undefined;
  recurring: RecurringTransaction[];
  goals: SavingsGoal[];
  accounts: Account[]; // includes archived accounts
  settings: UserSettings;
  filters: FilterState;

  // Full state (includes soft-deleted tombstones — for the sync engine)
  dataset: SyncDataset;
  applySyncResult: (merged: SyncDataset, namespace: string) => void;
  /** False until the current user's data has loaded. Never sync or save before then. */
  isDataReady: boolean;
  storageError: string | null;

  // Filtered Data & Stats
  /** Matches every filter except the account, so accounts can be compared side by side. */
  periodTransactions: Transaction[];
  filteredTransactions: Transaction[];
  totalIncome: number;
  totalExpenses: number;
  netSavings: number;
  savingsRate: number;
  topSpendingCategory: { category: Category | null; amount: number };

  // Accounts
  defaultAccount: Account | undefined;
  accountBalances: Map<string, number>; // all-time balance per account
  totalBalance: number;
  goalFunds: Map<string, GoalBalance>; // what each goal holds, by goal ID
  reserved: Map<string, number>; // money set aside for goals, by account ID
  /** Every transaction in the account selected in the filter, for any period. */
  accountTransactions: Transaction[];

  // Actions - Transactions
  addTransaction: (data: Omit<Transaction, 'id' | 'createdAt'>) => void;
  addTransactions: (items: Omit<Transaction, 'id' | 'createdAt'>[]) => void;
  /** Adds statement rows, and turns entries already in another account into transfers with this one. */
  importTransactions: (items: Omit<Transaction, 'id' | 'createdAt'>[], conversions: TransferConversion[]) => void;
  updateTransaction: (id: string, data: Partial<Transaction>) => void;
  deleteTransaction: (id: string) => void;
  /** Logs money a friend paid back. It changes the account balance but is not income. */
  settleShare: (item: Settlement, payment: Pick<Transaction, 'amount' | 'accountId' | 'paymentMethod' | 'date'>) => void;
  /** Moves income and expenses to another account. Transfers are skipped. */
  moveToAccount: (ids: ReadonlySet<string>, accountId: string) => void;

  // Actions - Many transactions at once. Each is one state update, so one save and one sync.
  /** Skips transfers and rows the category does not fit. */
  changeCategoryOf: (ids: ReadonlySet<string>, categoryId: string) => void;
  addTagTo: (ids: ReadonlySet<string>, tag: string) => void;
  /** Can be taken back with `undoDelete` until `dismissUndo`. */
  deleteTransactions: (ids: ReadonlySet<string>) => void;
  /** What the last bulk delete removed, while it can still be undone. */
  undoableIds: ReadonlySet<string> | null;
  undoDelete: () => void;
  dismissUndo: () => void;

  // Actions - Accounts
  addAccount: (data: AccountDetails & Pick<Account, 'isDefault'>) => void;
  updateAccount: (id: string, data: Partial<AccountDetails & Pick<Account, 'isArchived'>>) => void;
  /** Adds a transaction for the difference between the tracked and the actual balance. */
  reconcileAccount: (id: string, actualBalance: number, date: string) => void;
  /** Records interest or a fee that the bank charged on a card. */
  addCardFee: (cardId: string, fee: Pick<Transaction, 'title' | 'amount' | 'date'>) => void;
  setDefaultAccount: (id: string) => void;
  /** Deletes an account after moving everything in it to another one. */
  deleteAccount: (id: string, reassignToId: string) => void;

  // Actions - Categories
  addCategory: (category: Omit<Category, 'id'>) => void;
  updateCategory: (id: string, data: Partial<Category>) => void;
  deleteCategory: (id: string) => boolean;

  // Actions - Category rules
  addRule: (data: Pick<CategoryRule, 'pattern' | 'categoryId'>) => void;
  updateRule: (id: string, data: Partial<Pick<CategoryRule, 'pattern' | 'categoryId'>>) => void;
  deleteRule: (id: string) => void;

  // Actions - Payment Methods
  addPaymentMethod: (pm: Omit<PaymentMethodItem, 'id'>) => void;
  updatePaymentMethod: (id: string, data: Partial<PaymentMethodItem>) => void;
  deletePaymentMethod: (id: string) => boolean;

  // Actions - Budgets
  addBudget: (budget: Omit<Budget, 'id'>) => void;
  updateBudget: (id: string, data: Partial<Budget>) => void;
  deleteBudget: (id: string) => void;
  /** Sets the cap on all spending in a month. Null removes it. */
  setOverallBudget: (data: Pick<Budget, 'monthlyLimit' | 'alertThresholdPercentage'> | null) => void;

  // Actions - Savings goals
  addGoal: (data: GoalDetails) => void;
  updateGoal: (id: string, data: Partial<GoalDetails>) => void;
  /** The money it holds becomes free to spend. With an account, it is also moved there. */
  deleteGoal: (id: string, moveToId?: string) => void;

  // Actions - Recurring
  addRecurring: (recurring: Omit<RecurringTransaction, 'id'>) => void;
  updateRecurring: (id: string, data: Partial<RecurringTransaction>) => void;
  deleteRecurring: (id: string) => void;
  /** Logs one cycle of each item, or every overdue one. Returns how many transactions were added. */
  logRecurring: (ids: readonly string[], mode: 'one' | 'all') => number;

  // Actions - Settings & Filters
  updateSettings: (data: Partial<UserSettings>) => void;
  toggleTheme: () => void;
  isDark: boolean;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  resetFilters: () => void;
  
  // Data Management
  clearData: () => void;
  exportJSON: () => void;
  /** When this user last downloaded a full backup on this device. */
  lastBackup: string | null;
  exportCSV: () => void;
  isExportModalOpen: boolean;
  setIsExportModalOpen: (open: boolean) => void;
  openExportModal: () => void;
  closeExportModal: () => void;
  importJSON: (jsonString: string) => boolean;
}

const defaultFilters: FilterState = {
  dateRange: 'this_month',
  categoryId: 'all',
  accountId: 'all',
  paymentMethod: 'all',
  type: 'all',
  receipt: 'all',
  searchQuery: '',
  sortBy: 'date_desc',
};

const PERSIST_ERROR = 'Your latest changes could not be saved on this device. Free up some storage, then export a backup.';

const generateId = (): string =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

/** Applies changes to one record and marks it as the newest version. */
function revise<T extends SyncMeta & { id: string }>(items: T[], id: string, changes: Partial<T>): T[] {
  return items.map((item) => (item.id === id ? bump(item, changes, new Date().toISOString()) : item));
}

const newMeta = () => ({
  rev: 1,
  updatedAt: new Date().toISOString(),
  isDeleted: false,
  syncStatus: 'pending' as const,
});

/** Saves a collection to IndexedDB whenever it changes. A null namespace means "not safe to save yet". */
function usePersistedCollection<K extends keyof SyncDataset>(
  name: K,
  items: SyncDataset[K],
  namespace: string | null,
  onError: () => void
) {
  useEffect(() => {
    if (namespace === null) return;
    saveCollection(name, items, namespace).catch((err) => {
      console.error(`[TrackWise] Could not save ${name}:`, err);
      onError();
    });
  }, [name, items, namespace, onError]);
}

const ExpenseContext = createContext<ExpenseContextType | undefined>(undefined);

export const ExpenseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [rawTransactions, setRawTransactions] = useState<Transaction[]>([]);
  const [rawCategories, setRawCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [rawPaymentMethods, setRawPaymentMethods] = useState<PaymentMethodItem[]>(DEFAULT_PAYMENT_METHODS);
  const [rawBudgets, setRawBudgets] = useState<Budget[]>([]);
  const [rawRecurring, setRawRecurring] = useState<RecurringTransaction[]>([]);
  const [rawAccounts, setRawAccounts] = useState<Account[]>([]);
  const [rawRules, setRawRules] = useState<CategoryRule[]>([]);
  const [rawGoals, setRawGoals] = useState<SavingsGoal[]>([]);
  const [settings, setSettings] = useState<UserSettings>(getStoredSettings);
  // Before the children draw their amounts and dates
  setAmountsHidden(Boolean(settings.hideAmounts));
  setDateFormat(settings.dateFormat);
  const [filters, setFilters] = useState<FilterState>(defaultFilters);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [backupSavedAt, setBackupSavedAt] = useState('');
  const [undoableIds, setUndoableIds] = useState<ReadonlySet<string> | null>(null);

  const dataset = useMemo<SyncDataset>(
    () => ({
      transactions: rawTransactions,
      budgets: rawBudgets,
      recurring: rawRecurring,
      accounts: rawAccounts,
      categories: rawCategories,
      paymentMethods: rawPaymentMethods,
      rules: rawRules,
      goals: rawGoals,
    }),
    [rawTransactions, rawBudgets, rawRecurring, rawAccounts, rawCategories, rawPaymentMethods, rawRules, rawGoals]
  );

  const setDataset = (data: SyncDataset) => {
    setRawTransactions(data.transactions);
    setRawBudgets(data.budgets);
    setRawRecurring(data.recurring);
    setRawAccounts(data.accounts);
    setRawCategories(data.categories);
    setRawPaymentMethods(data.paymentMethods);
    setRawRules(data.rules);
    setRawGoals(data.goals);
  };

  // Active-only views (soft-deleted tombstones are strictly hidden from all UI views, charts, budgets & balance calculations)
  const accounts = useMemo(() => sortAccounts(rawAccounts.filter(a => !a.isDeleted)), [rawAccounts]);
  const transactions = useMemo(
    () => resolvePaybacks(resolveOrphanAccounts(rawTransactions.filter(tx => !tx.isDeleted), rawAccounts)),
    [rawTransactions, rawAccounts]
  );
  const budgets = useMemo(() => rawBudgets.filter(b => !b.isDeleted && !isOverall(b)), [rawBudgets]);
  const overallBudget = useMemo(() => rawBudgets.find(b => !b.isDeleted && isOverall(b)), [rawBudgets]);
  const recurring = useMemo(
    () => resolveOrphanAccounts(rawRecurring.filter(r => !r.isDeleted), rawAccounts),
    [rawRecurring, rawAccounts]
  );
  const categories = useMemo(() => rawCategories.filter(c => !c.isDeleted), [rawCategories]);
  const paymentMethods = useMemo(() => rawPaymentMethods.filter(p => !p.isDeleted), [rawPaymentMethods]);
  const rules = useMemo(() => rawRules.filter(r => !r.isDeleted), [rawRules]);
  const goals = useMemo(() => rawGoals.filter(g => !g.isDeleted), [rawGoals]);
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const stored = getStoredSettings();
    if (stored.theme === 'dark') return true;
    if (stored.theme === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const openExportModal = () => setIsExportModalOpen(true);
  const closeExportModal = () => setIsExportModalOpen(false);

  // Sync theme to document.documentElement
  useEffect(() => {
    const root = document.documentElement;
    const checkDark = () => {
      if (settings.theme === 'dark') return true;
      if (settings.theme === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    };

    const shouldBeDark = checkDark();
    setIsDark(shouldBeDark);
    if (shouldBeDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    if (settings.theme === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = (e: MediaQueryListEvent) => {
        setIsDark(e.matches);
        if (e.matches) {
          root.classList.add('dark');
        } else {
          root.classList.remove('dark');
        }
      };
      mediaQuery.addEventListener('change', listener);
      return () => mediaQuery.removeEventListener('change', listener);
    }
  }, [settings.theme]);

  const toggleTheme = () => {
    setSettings((prev) => {
      const currentIsDark =
        prev.theme === 'dark' ||
        (prev.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      const nextTheme = currentIsDark ? 'light' : 'dark';
      return { ...prev, theme: nextTheme };
    });
  };

  const { user, isOfflineMode } = useGoogleAuth();
  // On the login screen nobody has chosen whose data to open, so nothing is loaded or created.
  const hasSession = Boolean(user) || isOfflineMode;
  const currentNamespace = user?.email || GUEST_NAMESPACE;
  const activeNamespaceRef = useRef(currentNamespace);
  activeNamespaceRef.current = currentNamespace;

  // Whose data is in state right now. It lags behind currentNamespace while a different
  // user's data loads, and nothing may be saved or synced until the two match again.
  const [loadedNamespace, setLoadedNamespace] = useState<string | null>(null);
  const isDataReady = hasSession && loadedNamespace === currentNamespace;
  const [storageError, setStorageError] = useState<string | null>(null);

  // Asynchronously load and isolate data per user email / guest in IndexedDB
  useEffect(() => {
    setUndoableIds(null); // belongs to the previous user
    if (!hasSession) return;
    let isCurrent = true;
    const onBlocked = () =>
      setStorageError('TrackWise is open in another tab with an older version. Close the other tabs to continue.');
    window.addEventListener(DB_BLOCKED_EVENT, onBlocked);

    loadUserDataset(currentNamespace)
      .then((data) => {
        if (!isCurrent) return;
        setDataset(data);
        setFilters(prev => ({ ...prev, accountId: 'all' }));
        setLoadedNamespace(currentNamespace);
        setStorageError(null);
      })
      .catch((err) => {
        // Stay "not ready", so empty state can never overwrite data that failed to load.
        console.error('[TrackWise] Error loading IndexedDB for namespace:', currentNamespace, err);
        if (isCurrent) {
          setStorageError('Your saved data could not be opened, so changes will not be saved. Reload the page to try again.');
        }
      });

    return () => {
      isCurrent = false;
      window.removeEventListener(DB_BLOCKED_EVENT, onBlocked);
    };
  }, [currentNamespace, hasSession]);

  // Asynchronously persist changes to IndexedDB isolated by user namespace
  const reportSaveError = useCallback(() => setStorageError(PERSIST_ERROR), []);
  const saveNamespace = isDataReady ? currentNamespace : null;
  usePersistedCollection('transactions', rawTransactions, saveNamespace, reportSaveError);
  usePersistedCollection('budgets', rawBudgets, saveNamespace, reportSaveError);
  usePersistedCollection('recurring', rawRecurring, saveNamespace, reportSaveError);
  usePersistedCollection('accounts', rawAccounts, saveNamespace, reportSaveError);
  usePersistedCollection('categories', rawCategories, saveNamespace, reportSaveError);
  usePersistedCollection('paymentMethods', rawPaymentMethods, saveNamespace, reportSaveError);
  usePersistedCollection('rules', rawRules, saveNamespace, reportSaveError);
  usePersistedCollection('goals', rawGoals, saveNamespace, reportSaveError);

  // Merge rather than replace: the user may have made changes while the sync was running.
  const applySyncResult = useCallback((merged: SyncDataset, namespace: string) => {
    if (activeNamespaceRef.current !== namespace) return;
    const now = Date.now();
    setRawTransactions(prev => mergeTransactions(prev, merged.transactions, now));
    setRawBudgets(prev => mergeEntityCollections(prev, merged.budgets, now));
    setRawRecurring(prev => mergeEntityCollections(prev, merged.recurring, now));
    setRawAccounts(prev => mergeEntityCollections(prev, merged.accounts, now, true));
    setRawCategories(prev => mergeEntityCollections(prev, merged.categories, now, true));
    setRawPaymentMethods(prev => mergeEntityCollections(prev, merged.paymentMethods, now, true));
    setRawRules(prev => mergeEntityCollections(prev, merged.rules, now));
    setRawGoals(prev => mergeEntityCollections(prev, merged.goals, now));
  }, []);

  // Keep localStorage strictly for lightweight UI flags and user settings
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const defaultAccount = useMemo(() => getDefaultAccount(accounts), [accounts]);
  const accountBalances = useMemo(() => computeAccountBalances(accounts, transactions), [accounts, transactions]);
  const totalBalance = useMemo(() => sumBalances(accountBalances), [accountBalances]);
  const goalFunds = useMemo(() => goalBalances(goals, transactions), [goals, transactions]);
  const reserved = useMemo(() => reservedByAccount(goalFunds), [goalFunds]);
  const accountTransactions = useMemo(
    () => filterByAccount(transactions, filters.accountId),
    [transactions, filters.accountId]
  );

  // The selected account can disappear when it is deleted here or on another device
  useEffect(() => {
    if (filters.accountId !== 'all' && !accounts.some(a => a.id === filters.accountId)) {
      setFilters(prev => ({ ...prev, accountId: 'all' }));
    }
  }, [accounts, filters.accountId]);

  // Filtered transactions computation
  const periodTransactions = useMemo(() => {
    const now = new Date();
    let startDate: Date | null = null;
    let endDate: Date | null = null;

    switch (filters.dateRange) {
      case 'this_month':
        startDate = startOfMonth(now);
        endDate = endOfMonth(now);
        break;
      case 'last_month': {
        const lastMonth = subMonths(now, 1);
        startDate = startOfMonth(lastMonth);
        endDate = endOfMonth(lastMonth);
        break;
      }
      case 'last_30_days':
        startDate = subDays(now, 30);
        endDate = now;
        break;
      case 'this_year':
        startDate = startOfYear(now);
        endDate = endOfYear(now);
        break;
      case 'custom':
        if (filters.customStartDate) startDate = parseISO(filters.customStartDate);
        if (filters.customEndDate) endDate = parseISO(filters.customEndDate);
        break;
      case 'all':
      default:
        startDate = null;
        endDate = null;
        break;
    }

    return transactions
      .filter((tx) => {
        // Exclude soft-deleted items
        if (tx.isDeleted) return false;

        // Date range filter
        if (startDate || endDate) {
          try {
            const txDate = parseISO(tx.date);
            if (startDate && endDate) {
              if (!isWithinInterval(txDate, { start: startDate, end: endDate })) return false;
            } else if (startDate && txDate < startDate) {
              return false;
            } else if (endDate && txDate > endDate) {
              return false;
            }
          } catch {
            return false;
          }
        }

        // Type filter
        if (filters.type !== 'all' && tx.type !== filters.type) {
          return false;
        }

        // Category filter
        if (filters.categoryId !== 'all' && !inCategory(tx, filters.categoryId)) {
          return false;
        }

        // Payment method filter (transfers have no payment method)
        if (filters.paymentMethod !== 'all' && (tx.type === 'transfer' || tx.paymentMethod !== filters.paymentMethod)) {
          return false;
        }

        if (!matchesAmountAndReceipt(tx, filters)) return false;

        // Search query filter (matches title, notes, or tags)
        if (filters.searchQuery.trim()) {
          const query = filters.searchQuery.toLowerCase();
          const matchTitle = tx.title.toLowerCase().includes(query);
          const matchNotes = tx.notes ? tx.notes.toLowerCase().includes(query) : false;
          const matchTags = tx.tags ? tx.tags.some(tag => tag.toLowerCase().includes(query)) : false;
          if (!matchTitle && !matchNotes && !matchTags) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (filters.sortBy === 'date_desc') {
          return new Date(b.date).getTime() - new Date(a.date).getTime();
        }
        if (filters.sortBy === 'date_asc') {
          return new Date(a.date).getTime() - new Date(b.date).getTime();
        }
        if (filters.sortBy === 'amount_desc') {
          return b.amount - a.amount;
        }
        if (filters.sortBy === 'amount_asc') {
          return a.amount - b.amount;
        }
        return 0;
      });
  }, [transactions, filters]);

  const filteredTransactions = useMemo(
    () => filterByAccount(periodTransactions, filters.accountId),
    [periodTransactions, filters.accountId]
  );

  // Key Summary Stats based on filtered transactions
  const { income: totalIncome, expense: totalExpenses, net: netSavings } = useMemo(
    () => computeTotals(filteredTransactions, filters.categoryId),
    [filteredTransactions, filters.categoryId]
  );
  const savingsRate = totalIncome > 0 ? Math.max(0, (netSavings / totalIncome) * 100) : 0;

  const topSpendingCategory = useMemo(() => {
    let topCatId = '';
    let maxAmount = 0;
    spendByCategory(filteredTransactions).forEach((amount, catId) => {
      if (amount > maxAmount) {
        maxAmount = amount;
        topCatId = catId;
      }
    });

    const category = categories.find(c => c.id === topCatId) || null;
    return { category, amount: maxAmount };
  }, [filteredTransactions, categories]);

  // Transaction Actions (with monotonic rev & soft-delete tombstones)
  const createTransaction = (data: Omit<Transaction, 'id' | 'createdAt'>): Transaction => {
    const meta = newMeta();
    return {
      ...data,
      paymentMethod: normalizePaymentMethod(data.paymentMethod),
      receiptRev: data.receiptUrl ? 1 : undefined,
      id: generateId(),
      createdAt: meta.updatedAt,
      ...meta,
    };
  };

  const addTransactions = (items: Omit<Transaction, 'id' | 'createdAt'>[]) => {
    const created = items.map(createTransaction);
    setRawTransactions(prev => [...created, ...prev]);
  };

  const importTransactions = (items: Omit<Transaction, 'id' | 'createdAt'>[], conversions: TransferConversion[]) => {
    const created = items.map(createTransaction);
    const changes = new Map(conversions.map(c => [c.id, c.changes]));
    const now = new Date().toISOString();
    setRawTransactions(prev => [
      ...created,
      ...prev.map(tx => (changes.has(tx.id) && !tx.isDeleted ? bump(tx, changes.get(tx.id)!, now) : tx)),
    ]);
  };

  const addTransaction = (data: Omit<Transaction, 'id' | 'createdAt'>) => addTransactions([data]);

  const updateTransaction = (id: string, data: Partial<Transaction>) => {
    setRawTransactions(prev => {
      const current = prev.find(tx => tx.id === id);
      if (!current) return prev;
      const changes = { ...data };
      if (data.paymentMethod) changes.paymentMethod = normalizePaymentMethod(data.paymentMethod);
      if ('receiptUrl' in data && data.receiptUrl !== current.receiptUrl) {
        changes.receiptRev = receiptRevOf(current) + 1;
        changes.receiptDeleted = data.receiptUrl ? undefined : true;
        changes.receiptDriveId = undefined;
      }
      return revise(prev, id, changes);
    });
  };

  const deleteTransaction = (id: string) => setRawTransactions(prev => revise(prev, id, { isDeleted: true }));

  const settleShare = (
    { tx, share }: Settlement,
    payment: Pick<Transaction, 'amount' | 'accountId' | 'paymentMethod' | 'date'>
  ) => {
    const income = categories.filter(c => c.type !== 'expense');
    const payback: Transaction = {
      ...createTransaction({
        ...payment,
        title: `${share.person} paid back: ${tx.title}`,
        type: 'income',
        categoryId: (income.find(c => c.id === 'cat_other_income') ?? income[0])?.id ?? '',
        tags: [],
        settles: share.id,
      }),
      id: paybackId(share.id, rawTransactions),
    };
    setRawTransactions(prev => (prev.some(t => t.id === payback.id) ? prev : [payback, ...prev]));
  };

  const moveToAccount = (ids: ReadonlySet<string>, accountId: string) => {
    const target = accounts.find(a => a.id === accountId);
    if (target) setRawTransactions(prev => moveTransactions(prev, ids, target, new Date().toISOString()));
  };

  const changeCategoryOf = (ids: ReadonlySet<string>, categoryId: string) => {
    const category = categories.find(c => c.id === categoryId);
    const now = new Date().toISOString();
    if (category) setRawTransactions(prev => changeCategory(prev, ids, category, now));
  };

  const addTagTo = (ids: ReadonlySet<string>, tag: string) => {
    const now = new Date().toISOString();
    setRawTransactions(prev => addTag(prev, ids, tag, now));
  };

  const deleteTransactions = (ids: ReadonlySet<string>) => {
    // Only what this deletes, so undo never brings back something deleted earlier
    const removed = new Set(transactions.filter(tx => ids.has(tx.id)).map(tx => tx.id));
    if (removed.size === 0) return;
    const now = new Date().toISOString();
    setRawTransactions(prev => softDelete(prev, removed, now));
    setUndoableIds(removed);
  };

  const dismissUndo = useCallback(() => setUndoableIds(null), []);

  const undoDelete = () => {
    if (!undoableIds) return;
    const now = new Date().toISOString();
    setRawTransactions(prev => restoreDeleted(prev, undoableIds, now));
    setUndoableIds(null);
  };

  // Account Actions
  const addAccount = (data: AccountDetails & Pick<Account, 'isDefault'>) => {
    const meta = newMeta();
    const account: Account = { ...data, isDefault: false, id: `acc_${generateId()}`, createdAt: meta.updatedAt, ...meta };
    setRawAccounts(prev => {
      const next = [...prev, account];
      return data.isDefault ? withDefaultAccount(next, account.id, meta.updatedAt) : next;
    });
  };

  const updateAccount = (
    id: string,
    data: Partial<AccountDetails & Pick<Account, 'isArchived'>>
  ) => {
    // The default account receives new transactions, so it cannot be hidden.
    if (data.isArchived && defaultAccount?.id === id) return;
    setRawAccounts(prev => revise<Account>(prev, id, data));
  };

  /** Adds one of the app's own categories the first time it is needed. */
  const ensureCategory = (category: Category) =>
    setRawCategories(prev => {
      const existing = prev.find(c => c.id === category.id);
      if (!existing) return [...prev, { ...category, ...newMeta() }];
      return existing.isDeleted ? revise(prev, existing.id, { isDeleted: false }) : prev;
    });

  const reconcileAccount = (id: string, actualBalance: number, date: string) => {
    const account = accounts.find(a => a.id === id);
    const tx = account && adjustmentTransaction(account, accountBalances.get(id) ?? 0, actualBalance, date);
    if (!tx) return;
    ensureCategory(ADJUSTMENT_CATEGORY);
    addTransaction(tx);
  };

  const addCardFee = (cardId: string, fee: Pick<Transaction, 'title' | 'amount' | 'date'>) => {
    ensureCategory(CARD_FEES_CATEGORY);
    addTransaction({ ...fee, type: 'expense', categoryId: CARD_FEES_CATEGORY.id, accountId: cardId, paymentMethod: 'UPI', tags: [] });
  };

  const setDefaultAccount = (id: string) => {
    if (!accounts.some(a => a.id === id && isUsableAccount(a))) return;
    setRawAccounts(prev => withDefaultAccount(prev, id, new Date().toISOString()));
  };

  const deleteAccount = (id: string, reassignToId: string) => {
    const next = deleteAccountAndReassign(dataset, id, reassignToId, new Date().toISOString());
    setRawAccounts(next.accounts);
    setRawTransactions(next.transactions);
    setRawRecurring(next.recurring);
    const now = new Date().toISOString();
    setRawGoals(prev => prev.map(g => (g.linkedAccountId === id && !g.isDeleted ? bump(g, { linkedAccountId: reassignToId }, now) : g)));
  };

  // Category Actions
  const addCategory = (data: Omit<Category, 'id'>) => {
    setRawCategories(prev => [...prev, { ...data, id: `cat_${generateId()}`, ...newMeta() }]);
  };

  const updateCategory = (id: string, data: Partial<Category>) => setRawCategories(prev => revise(prev, id, data));

  const deleteCategory = (id: string): boolean => {
    if (categories.length <= 1) {
      return false; // prevent deleting the last remaining category
    }
    setRawCategories(prev => revise(prev, id, { isDeleted: true }));
    return true;
  };

  // Category Rule Actions
  const addRule = (data: Pick<CategoryRule, 'pattern' | 'categoryId'>) => {
    const meta = newMeta();
    setRawRules(prev => [...prev, { ...data, id: `rule_${generateId()}`, createdAt: meta.updatedAt, ...meta }]);
  };

  const updateRule = (id: string, data: Partial<Pick<CategoryRule, 'pattern' | 'categoryId'>>) =>
    setRawRules(prev => revise<CategoryRule>(prev, id, data));

  const deleteRule = (id: string) => setRawRules(prev => revise<CategoryRule>(prev, id, { isDeleted: true }));

  // Payment Method Actions
  const addPaymentMethod = (data: Omit<PaymentMethodItem, 'id'>) => {
    setRawPaymentMethods(prev => [...prev, { ...data, id: `pm_${generateId()}`, ...newMeta() }]);
  };

  const updatePaymentMethod = (id: string, data: Partial<PaymentMethodItem>) =>
    setRawPaymentMethods(prev => revise(prev, id, data));

  const deletePaymentMethod = (id: string): boolean => {
    if (paymentMethods.length <= 1) {
      return false; // prevent deleting the last remaining payment method
    }
    setRawPaymentMethods(prev => revise(prev, id, { isDeleted: true }));
    return true;
  };

  // Budget Actions
  const addBudget = (data: Omit<Budget, 'id'>) => {
    setRawBudgets(prev => [...prev, { ...data, id: `budget_${generateId()}`, ...newMeta() }]);
  };

  const updateBudget = (id: string, data: Partial<Budget>) => setRawBudgets(prev => revise(prev, id, data));

  const deleteBudget = (id: string) => setRawBudgets(prev => revise(prev, id, { isDeleted: true }));

  const setOverallBudget = (data: Pick<Budget, 'monthlyLimit' | 'alertThresholdPercentage'> | null) => {
    setRawBudgets(prev => {
      if (prev.some(b => b.id === OVERALL_BUDGET_ID)) {
        return revise(prev, OVERALL_BUDGET_ID, data ? { ...data, isDeleted: false } : { isDeleted: true });
      }
      return data ? [...prev, { ...data, id: OVERALL_BUDGET_ID, categoryId: OVERALL_CATEGORY, ...newMeta() }] : prev;
    });
  };

  // Savings Goal Actions
  const addGoal = (data: GoalDetails) => {
    const meta = newMeta();
    setRawGoals(prev => [...prev, { ...data, id: `goal_${generateId()}`, createdAt: meta.updatedAt, ...meta }]);
  };

  const updateGoal = (id: string, data: Partial<GoalDetails>) => setRawGoals(prev => revise<SavingsGoal>(prev, id, data));

  const deleteGoal = (id: string, moveToId?: string) => {
    const goal = goals.find(g => g.id === id);
    if (!goal) return;
    // Without a move the money stays where it is, and is free to spend because the goal is gone
    const moves = moveToId ? [...(goalFunds.get(id)?.byAccount ?? [])].filter(([from]) => from && from !== moveToId) : [];
    if (moves.length > 0) {
      addTransactions(
        moves.map(([from, amount]) =>
          goalTransfer(goal, {
            amount,
            date: format(new Date(), 'yyyy-MM-dd'),
            from,
            to: moveToId!,
            paymentMethod: defaultPaymentMethodFor(accounts.find(a => a.id === from)?.type),
            isOut: true,
          })
        )
      );
    }
    setRawGoals(prev => revise<SavingsGoal>(prev, id, { isDeleted: true }));
  };

  // Recurring Actions
  const addRecurring = (data: Omit<RecurringTransaction, 'id'>) => {
    setRawRecurring(prev => [
      ...prev,
      { ...data, paymentMethod: normalizePaymentMethod(data.paymentMethod), id: `rec_${generateId()}`, ...newMeta() },
    ]);
  };

  const updateRecurring = (id: string, data: Partial<RecurringTransaction>) => {
    const changes = data.paymentMethod
      ? { ...data, paymentMethod: normalizePaymentMethod(data.paymentMethod) }
      : data;
    setRawRecurring(prev => revise(prev, id, changes));
  };

  const deleteRecurring = (id: string) => setRawRecurring(prev => revise(prev, id, { isDeleted: true }));

  const logRecurring = (ids: readonly string[], mode: 'one' | 'all'): number => {
    const today = format(new Date(), 'yyyy-MM-dd');
    const now = new Date().toISOString();
    const created: Transaction[] = [];
    const next = new Map<string, RecurringTransaction>();
    for (const rec of recurring) {
      if (!ids.includes(rec.id)) continue;
      const result = logCycles(rec, mode, today, now, generateId);
      if (result.transactions.length === 0) continue;
      created.push(...result.transactions);
      next.set(rec.id, result.item);
    }
    if (created.length > 0) {
      setRawTransactions(prev => [...created, ...prev]);
      setRawRecurring(prev => prev.map(rec => next.get(rec.id) ?? rec));
    }
    return created.length;
  };

  // User Settings Actions
  const updateSettings = (data: Partial<UserSettings>) => {
    setSettings(prev => ({ ...prev, ...data }));
  };

  const resetFilters = () => {
    setFilters(defaultFilters);
  };

  const clearData = () => {
    // Soft-delete all active records so multi-device Google Sheets sync propagates the wipe
    // cleanly without resurrecting rows on the next pull. Accounts are kept with a balance of 0.
    const now = new Date().toISOString();
    const deleteAll = <T extends SyncMeta>(items: T[]): T[] =>
      items.map(item =>
        item.isDeleted
          ? item
          : { ...item, isDeleted: true, rev: (item.rev || 1) + 1, updatedAt: now, syncStatus: 'pending' as const }
      );
    setRawTransactions(deleteAll);
    setRawBudgets(deleteAll);
    setRawRecurring(deleteAll);
    setRawGoals(deleteAll);
    setRawAccounts(prev => resetOpeningBalances(prev, now));
    setUndoableIds(null);
  };

  const exportJSON = () => {
    downloadJson(createBackup(dataset, settings), `trackwise_backup_${format(new Date(), 'yyyy-MM-dd')}.json`);
    const now = new Date().toISOString();
    saveLastBackup(currentNamespace, now);
    setBackupSavedAt(now); // only to show it
  };
  const lastBackup = useMemo(() => readLastBackup(currentNamespace), [currentNamespace, backupSavedAt]);

  const exportCSV = () => {
    setIsExportModalOpen(true);
  };

  const importJSON = (jsonString: string): boolean => {
    const restored = isDataReady ? restoreBackup(jsonString, dataset) : null;
    if (!restored) return false;
    setDataset(restored.data);
    setUndoableIds(null);
    if (restored.settings) setSettings(prev => cleanSettings({ ...prev, ...restored.settings, hideAmounts: prev.hideAmounts }));
    return true;
  };

  return (
    <ExpenseContext.Provider
      value={{
        transactions,
        categories,
        paymentMethods,
        rules,
        budgets,
        overallBudget,
        recurring,
        goals,
        accounts,
        dataset,
        applySyncResult,
        isDataReady,
        storageError,
        settings,
        filters,
        periodTransactions,
        filteredTransactions,
        totalIncome,
        totalExpenses,
        netSavings,
        savingsRate,
        topSpendingCategory,
        defaultAccount,
        accountBalances,
        totalBalance,
        goalFunds,
        reserved,
        accountTransactions,
        addTransaction,
        updateTransaction,
        deleteTransaction,
        settleShare,
        moveToAccount,
        changeCategoryOf,
        addTagTo,
        deleteTransactions,
        undoableIds,
        undoDelete,
        dismissUndo,
        addTransactions,
        importTransactions,
        addAccount,
        updateAccount,
        reconcileAccount,
        addCardFee,
        setDefaultAccount,
        deleteAccount,
        addCategory,
        updateCategory,
        deleteCategory,
        addRule,
        updateRule,
        deleteRule,
        addPaymentMethod,
        updatePaymentMethod,
        deletePaymentMethod,
        addBudget,
        updateBudget,
        deleteBudget,
        setOverallBudget,
        addGoal,
        updateGoal,
        deleteGoal,
        addRecurring,
        updateRecurring,
        deleteRecurring,
        logRecurring,
        updateSettings,
        toggleTheme,
        isDark,
        setFilters,
        resetFilters,
        clearData,
        exportJSON,
        lastBackup,
        exportCSV,
        isExportModalOpen,
        setIsExportModalOpen,
        openExportModal,
        closeExportModal,
        importJSON,
      }}
    >
      {children}
    </ExpenseContext.Provider>
  );
};

export const useExpense = () => {
  const context = useContext(ExpenseContext);
  if (!context) {
    throw new Error('useExpense must be used within an ExpenseProvider');
  }
  return context;
};

