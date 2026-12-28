import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ExpenseProvider, useExpense } from './context/ExpenseContext';
import { GoogleAuthProvider, useGoogleAuth } from './context/GoogleAuthContext';
import { LoginPortal } from './components/auth/LoginPortal';
import { Header } from './components/layout/Header';
import { Navbar } from './components/layout/Navbar';
import { OverviewDashboard } from './components/dashboard/OverviewDashboard';
import { TransactionList } from './components/transactions/TransactionList';
import { BudgetManager } from './components/budgets/BudgetManager';
import { RecurringManager } from './components/recurring/RecurringManager';
import { AnalyticsReports } from './components/analytics/AnalyticsReports';
import { SettingsView } from './components/settings/SettingsView';
import { TransactionModal } from './components/modals/TransactionModal';
import { CsvImportModal } from './components/modals/CsvImportModal';
import { ExportModal } from './components/modals/ExportModal';
import { AccountManager } from './components/accounts/AccountManager';
import { LegalLinks } from './components/legal/LegalLinks';
import { LEGAL_PATHS, LegalPage } from './components/legal/LegalPage';
import { Notice } from './components/common/Notice';
import { computeSyncFingerprint } from './services/sheets/schema';
import { Transaction } from './types';
import { Plus, WifiOff, AlertTriangle } from 'lucide-react';

const FOCUS_SYNC_THROTTLE_MS = 15_000; // At most once every 15 seconds

/** Fades out the splash screen from index.html once the first page has rendered. */
function useSplashDismissal() {
  useEffect(() => {
    const splash = document.getElementById('splash-screen');
    if (!splash) return;
    const timer = setTimeout(() => {
      splash.classList.add('splash-fade-out');
      setTimeout(() => splash.remove(), 500);
    }, 400);
    return () => clearTimeout(timer);
  }, []);
}

const MainApp: React.FC = () => {
  const { user, isOfflineMode, performSync, isTokenExpired, reconnectSync, syncInfo, dismissSyncNotice } = useGoogleAuth();
  const {
    isExportModalOpen,
    closeExportModal,
    dataset,
    applySyncResult,
    isDataReady,
    storageError,
    settings,
  } = useExpense();

  const [activeTab, setActiveTab] = useState('dashboard');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [transactionToEdit, setTransactionToEdit] = useState<Transaction | null>(null);
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [isInitialSyncDone, setIsInitialSyncDone] = useState(false);

  const initialSyncAttemptedRef = useRef<string | null>(null);
  const lastSyncedFingerprintRef = useRef<string | null>(null);
  const lastFocusSyncAtRef = useRef<number>(0);

  // Always-fresh snapshot ref so async sync triggers never use stale closures
  const latestDataRef = useRef({ dataset, currencySymbol: settings.currency.symbol });
  latestDataRef.current = { dataset, currencySymbol: settings.currency.symbol };

  /**
   * Execute a mutex-protected Pull -> Merge -> Push cycle and apply reconciled state
   * ONLY when the merged result actually differs from current local state.
   */
  const runReconciledSync = useCallback(async () => {
    // Until this user's data has loaded, state is empty or belongs to someone else.
    if (!user || !isDataReady || isTokenExpired || !navigator.onLine) return false;

    const { dataset: local, currencySymbol } = latestDataRef.current;
    const result = await performSync(local, currencySymbol);
    if (!result.success || !result.merged || !result.namespace) return false;

    // Record fingerprint BEFORE applying merged state so the debounced auto-sync
    // effect does not trigger a redundant follow-up push loop.
    lastSyncedFingerprintRef.current = computeSyncFingerprint(result.merged);
    if (result.changed) applySyncResult(result.merged, result.namespace);
    return true;
  }, [user, isDataReady, isTokenExpired, performSync, applySyncResult]);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Initial Pull-Before-Push Reconciliation on login or new device/domain
  useEffect(() => {
    if (!user) {
      initialSyncAttemptedRef.current = null;
      lastSyncedFingerprintRef.current = null;
      setIsInitialSyncDone(false);
      return;
    }
    if (!isDataReady || isTokenExpired || !navigator.onLine) return;
    if (initialSyncAttemptedRef.current === user.id) return;
    initialSyncAttemptedRef.current = user.id;

    runReconciledSync().finally(() => {
      lastFocusSyncAtRef.current = Date.now();
      setIsInitialSyncDone(true);
    });
  }, [user, isDataReady, isTokenExpired, runReconciledSync]);

  // Auto-Sync Debounced Engine: When local state changes and differs from last synced fingerprint
  useEffect(() => {
    if (!user || !isDataReady || isTokenExpired || !navigator.onLine) return;
    if (!isInitialSyncDone) return;

    const currentFingerprint = computeSyncFingerprint(dataset);
    if (currentFingerprint === lastSyncedFingerprintRef.current) {
      return;
    }

    const timer = setTimeout(() => {
      runReconciledSync();
    }, 1500);

    return () => clearTimeout(timer);
  }, [dataset, user, isDataReady, isTokenExpired, isInitialSyncDone, runReconciledSync]);

  // Sync on Reconnecting Online
  useEffect(() => {
    const handleOnlineSync = () => {
      if (user && !isTokenExpired) {
        lastFocusSyncAtRef.current = Date.now();
        runReconciledSync();
      }
    };
    window.addEventListener('online', handleOnlineSync);
    return () => window.removeEventListener('online', handleOnlineSync);
  }, [user, isTokenExpired, runReconciledSync]);

  // Throttled Focus / Visibility Sync (at most once every 15 seconds when switching back to app/tab)
  useEffect(() => {
    if (!user || isTokenExpired) return;

    const triggerThrottledFocusSync = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      const now = Date.now();
      if (now - lastFocusSyncAtRef.current < FOCUS_SYNC_THROTTLE_MS) {
        return;
      }
      lastFocusSyncAtRef.current = now;
      runReconciledSync();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerThrottledFocusSync();
      }
    };

    window.addEventListener('focus', triggerThrottledFocusSync);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('focus', triggerThrottledFocusSync);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user, isTokenExpired, runReconciledSync]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      // 'N' or Ctrl/Cmd + K opens Add Transaction
      if (e.key === 'n' || e.key === 'N' || ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K'))) {
        e.preventDefault();
        setTransactionToEdit(null);
        setIsAddModalOpen(true);
      }

      // Escape key closes modals
      if (e.key === 'Escape') {
        setIsAddModalOpen(false);
        setIsCsvModalOpen(false);
        closeExportModal();
        setTransactionToEdit(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleEditTransaction = (tx: Transaction) => {
    setTransactionToEdit(tx);
    setIsAddModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsAddModalOpen(false);
    setTransactionToEdit(null);
  };

  // If user is neither logged in nor in offline mode, show the entry gate Login Portal
  if (!user && !isOfflineMode) {
    return <LoginPortal />;
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] dark:bg-[#0b0f19] text-slate-800 dark:text-slate-100 flex flex-col font-['Plus_Jakarta_Sans',sans-serif] selection:bg-indigo-100 dark:selection:bg-indigo-900/40 selection:text-indigo-900 dark:selection:text-indigo-200 relative transition-colors duration-200">
      {/* Subtle Ambient Background Glow for Modern Fintech Depth */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-80 bg-gradient-to-b from-indigo-50/50 via-purple-50/20 to-transparent dark:from-indigo-950/25 dark:via-purple-950/10 dark:to-transparent pointer-events-none -z-10" />

      {/* Token Expired Subtle Notice */}
      {user && isTokenExpired && (
        <div className="bg-amber-500/95 dark:bg-amber-600/95 text-white text-xs font-semibold px-4 py-2 flex items-center justify-between shadow-sm z-30 transition animate-fade-in">
          <div className="flex items-center gap-2 mx-auto">
            <AlertTriangle size={15} />
            <span>Google Sheets session expired. Changes are saving locally!</span>
            <button
              onClick={reconnectSync}
              className="ml-2 px-2.5 py-0.5 bg-white text-amber-900 rounded-lg text-xs font-bold hover:bg-amber-100 transition shadow-2xs"
            >
              Reconnect Sync
            </button>
          </div>
        </div>
      )}

      {storageError && <Notice tone="error" messages={[storageError]} />}
      {user && syncInfo.errorMessage && (
        <Notice
          tone="error"
          messages={[syncInfo.errorMessage]}
          linkUrl={syncInfo.spreadsheetUrl}
          linkLabel="Open Google Sheet"
          onDismiss={dismissSyncNotice}
        />
      )}
      {user && syncInfo.warnings && (
        <Notice
          tone="warning"
          messages={syncInfo.warnings}
          linkUrl={syncInfo.spreadsheetUrl}
          linkLabel="Open Google Sheet"
          onDismiss={dismissSyncNotice}
        />
      )}

      {/* Offline Status Indicator */}
      {isOffline && (
        <div className="fixed bottom-20 left-4 sm:bottom-6 sm:left-6 z-40 px-3.5 py-2 bg-slate-900/95 dark:bg-slate-800/95 text-amber-300 text-xs font-semibold rounded-2xl shadow-xl border border-amber-500/30 backdrop-blur-md flex items-center gap-2 animate-fade-in">
          <WifiOff size={15} className="text-amber-400 animate-pulse" />
          <span>Offline Mode — All changes save locally</span>
        </div>
      )}

      {/* Top Header */}
      <Header
        onOpenAddModal={() => {
          setTransactionToEdit(null);
          setIsAddModalOpen(true);
        }}
        onNavigateToTab={(tab) => setActiveTab(tab)}
        onOpenCsvModal={() => setIsCsvModalOpen(true)}
        onManualSync={runReconciledSync}
      />

      {/* Navigation Sub-bar */}
      <Navbar activeTab={activeTab} setActiveTab={setActiveTab} />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8 pb-28 md:pb-8">
        {!isDataReady && !storageError && (
          <p className="py-16 text-center text-sm font-medium text-slate-400 dark:text-slate-500" role="status">
            Loading your data…
          </p>
        )}

        {isDataReady && activeTab === 'dashboard' && (
          <OverviewDashboard
            onOpenAddModal={() => {
              setTransactionToEdit(null);
              setIsAddModalOpen(true);
            }}
            onNavigateToTab={(tab) => setActiveTab(tab)}
            onEditTransaction={handleEditTransaction}
          />
        )}

        {isDataReady && activeTab === 'transactions' && (
          <TransactionList
            onOpenAddModal={() => {
              setTransactionToEdit(null);
              setIsAddModalOpen(true);
            }}
            onEditTransaction={handleEditTransaction}
            onOpenCsvModal={() => setIsCsvModalOpen(true)}
          />
        )}

        {isDataReady && activeTab === 'accounts' && <AccountManager />}

        {isDataReady && activeTab === 'budgets' && <BudgetManager />}

        {isDataReady && activeTab === 'recurring' && <RecurringManager />}

        {isDataReady && activeTab === 'analytics' && <AnalyticsReports />}

        {activeTab === 'settings' && <SettingsView onNavigateToTab={setActiveTab} />}
      </main>

      {/* Mobile Floating Action Button (FAB) */}
      <button
        onClick={() => {
          setTransactionToEdit(null);
          setIsAddModalOpen(true);
        }}
        className="md:hidden fixed bottom-20 right-4 z-30 w-13 h-13 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white shadow-lg shadow-indigo-300/80 dark:shadow-indigo-950/60 flex items-center justify-center transition-all p-3.5 focus:outline-none"
        aria-label="Add Transaction"
      >
        <Plus size={24} />
      </button>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 py-5 text-center text-xs text-slate-400 dark:text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p>© {new Date().getFullYear()} TrackWise — Private, Fast, Client-Side Expense Tracker</p>
          <LegalLinks />
          <div className="hidden md:flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
            <span>Press <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded font-mono text-[10px] text-slate-600 dark:text-slate-300">N</kbd> or <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded font-mono text-[10px] text-slate-600 dark:text-slate-300">Ctrl+K</kbd> for quick transaction</span>
          </div>
        </div>
      </footer>

      {/* Global Transaction Modal */}
      <TransactionModal
        isOpen={isAddModalOpen && isDataReady}
        onClose={handleCloseModal}
        transactionToEdit={transactionToEdit}
      />

      {/* CSV Bank Statement Import Modal */}
      <CsvImportModal
        isOpen={isCsvModalOpen && isDataReady}
        onClose={() => setIsCsvModalOpen(false)}
      />

      {/* CSV Period Export Modal */}
      <ExportModal
        isOpen={isExportModalOpen}
        onClose={closeExportModal}
      />
    </div>
  );
};

export function App() {
  useSplashDismissal();

  // Legal pages work without signing in, and without opening anyone's data.
  const legalPage = LEGAL_PATHS[window.location.pathname.replace(/\/+$/, '')];
  if (legalPage) return <LegalPage page={legalPage} />;

  return (
    <GoogleAuthProvider>
      <ExpenseProvider>
        <MainApp />
      </ExpenseProvider>
    </GoogleAuthProvider>
  );
}

export default App;
