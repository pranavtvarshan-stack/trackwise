import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  Account,
  Transaction, 
  Category, 
  Budget, 
  RecurringTransaction, 
  UserSettings, 
  FilterState,
  PaymentMethodItem,
  SyncDataset,
  SyncMeta
} from '../types';
import { getStoredSettings, saveSettings } from '../utils/storage';
import { DB_BLOCKED_EVENT, GUEST_NAMESPACE, loadUserDataset, saveCollection } from '../utils/idbStorage';
import { createBackup, downloadJson, restoreBackup } from '../utils/backup';
import {
  computeAccountBalances,
  computeTotals,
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
  addDays,
  addWeeks,
  addMonths,
  addYears,
  format
} from 'date-fns';
import { normalizePaymentMethod } from '../utils/formatters';

interface ExpenseContextType {
  // Active State (excludes soft-deleted tombstones for all UI views & calculations)
  transactions: Transaction[];
  categories: Category[];
  paymentMethods: PaymentMethodItem[];
  budgets: Budget[];
  recurring: RecurringTransaction[];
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
  /** Every transaction in the account selected in the filter, for any period. */
  accountTransactions: Transaction[];

  // Actions - Transactions
  addTransaction: (data: Omit<Transaction, 'id' | 'createdAt'>) => void;
  addTransactions: (items: Omit<Transaction, 'id' | 'createdAt'>[]) => void;
  updateTransaction: (id: string, data: Partial<Transaction>) => void;
  deleteTransaction: (id: string) => void;
  /** Moves income and expenses to another account. Transfers are skipped. */
  moveToAccount: (ids: ReadonlySet<string>, accountId: string) => void;

  // Actions - Accounts
  addAccount: (data: Pick<Account, 'name' | 'type' | 'openingBalance' | 'isDefault'>) => void;
  updateAccount: (id: string, data: Partial<Pick<Account, 'name' | 'type' | 'openingBalance' | 'isArchived'>>) => void;
  setDefaultAccount: (id: string) => void;
  /** Deletes an account after moving everything in it to another one. */
  deleteAccount: (id: string, reassignToId: string) => void;

  // Actions - Categories
  addCategory: (category: Omit<Category, 'id'>) => void;
  updateCategory: (id: string, data: Partial<Category>) => void;
  deleteCategory: (id: string) => boolean;

  // Actions - Payment Methods
  addPaymentMethod: (pm: Omit<PaymentMethodItem, 'id'>) => void;
  updatePaymentMethod: (id: string, data: Partial<PaymentMethodItem>) => void;
  deletePaymentMethod: (id: string) => boolean;

  // Actions - Budgets
  addBudget: (budget: Omit<Budget, 'id'>) => void;
  updateBudget: (id: string, data: Partial<Budget>) => void;
  deleteBudget: (id: string) => void;

  // Actions - Recurring
  addRecurring: (recurring: Omit<RecurringTransaction, 'id'>) => void;
  updateRecurring: (id: string, data: Partial<RecurringTransaction>) => void;
  deleteRecurring: (id: string) => void;
  processDueRecurring: () => number;

  // Actions - Settings & Filters
  updateSettings: (data: Partial<UserSettings>) => void;
  toggleTheme: () => void;
  isDark: boolean;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  resetFilters: () => void;
  
  // Data Management
  clearData: () => void;
  exportJSON: () => void;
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
  return items.map((item) =>
    item.id === id
      ? {
          ...item,
          ...changes,
          rev: (item.rev || 1) + 1,
          updatedAt: new Date().toISOString(),
          syncStatus: 'pending' as const,
        }
      : item
  );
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
  const [settings, setSettings] = useState<UserSettings>(getStoredSettings);
  const [filters, setFilters] = useState<FilterState>(defaultFilters);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  const dataset = useMemo<SyncDataset>(
    () => ({
      transactions: rawTransactions,
      budgets: rawBudgets,
      recurring: rawRecurring,
      accounts: rawAccounts,
      categories: rawCategories,
      paymentMethods: rawPaymentMethods,
    }),
    [rawTransactions, rawBudgets, rawRecurring, rawAccounts, rawCategories, rawPaymentMethods]
  );

  const setDataset = (data: SyncDataset) => {
    setRawTransactions(data.transactions);
    setRawBudgets(data.budgets);
    setRawRecurring(data.recurring);
    setRawAccounts(data.accounts);
    setRawCategories(data.categories);
    setRawPaymentMethods(data.paymentMethods);
  };

  // Active-only views (soft-deleted tombstones are strictly hidden from all UI views, charts, budgets & balance calculations)
  const accounts = useMemo(() => sortAccounts(rawAccounts.filter(a => !a.isDeleted)), [rawAccounts]);
  const transactions = useMemo(
    () => resolveOrphanAccounts(rawTransactions.filter(tx => !tx.isDeleted), rawAccounts),
    [rawTransactions, rawAccounts]
  );
  const budgets = useMemo(() => rawBudgets.filter(b => !b.isDeleted), [rawBudgets]);
  const recurring = useMemo(
    () => resolveOrphanAccounts(rawRecurring.filter(r => !r.isDeleted), rawAccounts),
    [rawRecurring, rawAccounts]
  );
  const categories = useMemo(() => rawCategories.filter(c => !c.isDeleted), [rawCategories]);
  const paymentMethods = useMemo(() => rawPaymentMethods.filter(p => !p.isDeleted), [rawPaymentMethods]);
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
  }, []);

  // Keep localStorage strictly for lightweight UI flags and user settings
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const defaultAccount = useMemo(() => getDefaultAccount(accounts), [accounts]);
  const accountBalances = useMemo(() => computeAccountBalances(accounts, transactions), [accounts, transactions]);
  const totalBalance = useMemo(() => sumBalances(accountBalances), [accountBalances]);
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
        if (filters.categoryId !== 'all' && tx.categoryId !== filters.categoryId) {
          return false;
        }

        // Payment method filter (transfers have no payment method)
        if (filters.paymentMethod !== 'all' && (tx.type === 'transfer' || tx.paymentMethod !== filters.paymentMethod)) {
          return false;
        }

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
    () => computeTotals(filteredTransactions),
    [filteredTransactions]
  );
  const savingsRate = totalIncome > 0 ? Math.max(0, (netSavings / totalIncome) * 100) : 0;

  const topSpendingCategory = useMemo(() => {
    const expensesByCategory: Record<string, number> = {};
    filteredTransactions
      .filter(tx => tx.type === 'expense')
      .forEach(tx => {
        expensesByCategory[tx.categoryId] = (expensesByCategory[tx.categoryId] || 0) + tx.amount;
      });

    let topCatId = '';
    let maxAmount = 0;
    Object.entries(expensesByCategory).forEach(([catId, amount]) => {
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

  const moveToAccount = (ids: ReadonlySet<string>, accountId: string) => {
    const target = accounts.find(a => a.id === accountId);
    if (target) setRawTransactions(prev => moveTransactions(prev, ids, target, new Date().toISOString()));
  };

  // Account Actions
  const addAccount = (data: Pick<Account, 'name' | 'type' | 'openingBalance' | 'isDefault'>) => {
    const meta = newMeta();
    const account: Account = { ...data, isDefault: false, id: `acc_${generateId()}`, createdAt: meta.updatedAt, ...meta };
    setRawAccounts(prev => {
      const next = [...prev, account];
      return data.isDefault ? withDefaultAccount(next, account.id, meta.updatedAt) : next;
    });
  };

  const updateAccount = (
    id: string,
    data: Partial<Pick<Account, 'name' | 'type' | 'openingBalance' | 'isArchived'>>
  ) => {
    // The default account receives new transactions, so it cannot be hidden.
    if (data.isArchived && defaultAccount?.id === id) return;
    setRawAccounts(prev => revise<Account>(prev, id, data));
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

  // Process due recurring transactions and insert them as transactions
  const processDueRecurring = (): number => {
    const today = format(new Date(), 'yyyy-MM-dd');
    const now = new Date().toISOString();
    let generatedCount = 0;
    const newTransactionsToAdd: Transaction[] = [];

    const updatedRecurring = rawRecurring.map(rec => {
      if (rec.isDeleted || !rec.active || rec.nextDueDate > today) {
        return rec;
      }

      // Create transaction for due item
      newTransactionsToAdd.push({
        id: `tx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        title: `${rec.title} (Recurring)`,
        amount: rec.amount,
        type: rec.type,
        categoryId: rec.categoryId,
        date: rec.nextDueDate,
        accountId: rec.accountId,
        paymentMethod: normalizePaymentMethod(rec.paymentMethod),
        notes: rec.notes || 'Auto-generated recurring payment',
        recurringId: rec.id,
        createdAt: now,
        updatedAt: now,
        isDeleted: false,
        rev: 1,
        syncStatus: 'pending',
      });
      generatedCount++;

      // Compute next due date
      const currentDate = parseISO(rec.nextDueDate);
      let nextDate = currentDate;
      switch (rec.frequency) {
        case 'daily':
          nextDate = addDays(currentDate, 1);
          break;
        case 'weekly':
          nextDate = addWeeks(currentDate, 1);
          break;
        case 'monthly':
          nextDate = addMonths(currentDate, 1);
          break;
        case 'yearly':
          nextDate = addYears(currentDate, 1);
          break;
      }

      return {
        ...rec,
        nextDueDate: format(nextDate, 'yyyy-MM-dd'),
        rev: (rec.rev || 1) + 1,
        updatedAt: now,
        syncStatus: 'pending' as const,
      };
    });

    if (generatedCount > 0) {
      setRawTransactions(prev => [...newTransactionsToAdd, ...prev]);
      setRawRecurring(updatedRecurring);
    }

    return generatedCount;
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
    setRawAccounts(prev => resetOpeningBalances(prev, now));
  };

  const exportJSON = () => {
    downloadJson(createBackup(dataset, settings), `trackwise_backup_${format(new Date(), 'yyyy-MM-dd')}.json`);
  };

  const exportCSV = () => {
    setIsExportModalOpen(true);
  };

  const importJSON = (jsonString: string): boolean => {
    const restored = isDataReady ? restoreBackup(jsonString, dataset) : null;
    if (!restored) return false;
    setDataset(restored.data);
    if (restored.settings) setSettings(prev => ({ ...prev, ...restored.settings }));
    return true;
  };

  return (
    <ExpenseContext.Provider
      value={{
        transactions,
        categories,
        paymentMethods,
        budgets,
        recurring,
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
        accountTransactions,
        addTransaction,
        updateTransaction,
        deleteTransaction,
        moveToAccount,
        addTransactions,
        addAccount,
        updateAccount,
        setDefaultAccount,
        deleteAccount,
        addCategory,
        updateCategory,
        deleteCategory,
        addPaymentMethod,
        updatePaymentMethod,
        deletePaymentMethod,
        addBudget,
        updateBudget,
        deleteBudget,
        addRecurring,
        updateRecurring,
        deleteRecurring,
        processDueRecurring,
        updateSettings,
        toggleTheme,
        isDark,
        setFilters,
        resetFilters,
        clearData,
        exportJSON,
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

