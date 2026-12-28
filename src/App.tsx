import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ExpenseProvider, useExpense } from './context/ExpenseContext';
import { GoogleAuthProvider, useGoogleAuth } from './context/GoogleAuthContext';
import { LoginPortal } from './components/auth/LoginPortal';
import { Header } from './components/layout/Header';
import { Navbar, navLabel } from './components/layout/Navbar';
import { OverviewDashboard } from './components/dashboard/OverviewDashboard';
import { TransactionList } from './components/transactions/TransactionList';
import { BudgetManager } from './components/budgets/BudgetManager';
import { GoalsManager } from './components/goals/GoalsManager';
import { RecurringManager } from './components/recurring/RecurringManager';
import { AnalyticsReports } from './components/analytics/AnalyticsReports';
import { SettingsView } from './components/settings/SettingsView';
import { TransactionModal } from './components/modals/TransactionModal';
import { CsvImportModal } from './components/modals/CsvImportModal';
import { ExportModal } from './components/modals/ExportModal';
import { AccountManager } from './components/accounts/AccountManager';
import { LegalLinks } from './components/legal/LegalLinks';
import { LEGAL_PATHS, LegalPage } from './components/legal/LegalPage';
import { AppLockGate } from './components/lock/AppLockGate';
import { UndoToast } from './components/common/UndoToast';
import { Notice } from './components/common/Notice';
import { PageSkeleton } from './components/common/PageSkeleton';
import { computeSyncFingerprint } from './services/sheets/schema';
import { Transaction } from './types';
import { TransactionDraft } from './utils/duplicate';
import { isConnecting } from './services/calendarSync';
import { WifiOff, AlertTriangle, Loader2 } from 'lucide-react';

/** Opened from "Add Transaction" on the installed app's icon. See public/trackwise.webmanifest. */
let isAddRequested = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('action') === 'add';

const SYNC_RETRY_MS = 60_000;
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
  const { user, isOfflineMode, performSync, isTokenExpired, reconnectSync, syncInfo, dismissSyncNotice, isAuthenticating, isSwitching, authError, clearAuthError } =
    useGoogleAuth();
  const {
    isExportModalOpen,
    closeExportModal,
    dataset,
    undoableIds,
    undoDelete,
    dismissUndo,
    applySyncResult,
    isDataReady,
    storageError,
    settings,
  } = useExpense();

  const [activeTab, setActiveTab] = useState(() => (isConnecting() ? 'recurring' : 'dashboard')); // back from connecting the calendar
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [transactionToEdit, setTransactionToEdit] = useState<Transaction | null>(null);
  const [draft, setDraft] = useState<TransactionDraft | null>(null);
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [isInitialSyncDone, setIsInitialSyncDone] = useState(false);

  const initialSyncAttemptedRef = useRef<string | null>(null);
  const lastSyncedFingerprintRef = useRef<string | null>(null);
  const lastFocusSyncAtRef = useRef<number>(0);
  const retryTimerRef = useRef<number>();
  const latestSyncRef = useRef<() => Promise<boolean>>();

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
    clearTimeout(retryTimerRef.current);
    if (result.canRetry) retryTimerRef.current = window.setTimeout(() => latestSyncRef.current?.(), SYNC_RETRY_MS);
    if (!result.success || !result.merged || !result.namespace) return false;

    // Record fingerprint BEFORE applying merged state so the debounced auto-sync
    // effect does not trigger a redundant follow-up push loop.
    lastSyncedFingerprintRef.current = computeSyncFingerprint(result.merged);
    if (result.changed) applySyncResult(result.merged, result.namespace);
    return true;
  }, [user, isDataReady, isTokenExpired, performSync, applySyncResult]);
  latestSyncRef.current = runReconciledSync;
  useEffect(() => () => clearTimeout(retryTimerRef.current), [user]);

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

  /** Opens the form for a new transaction, filled in with the draft if there is one. */
  const openAdd = (values: TransactionDraft | null = null) => {
    setTransactionToEdit(null);
    setDraft(values);
    setIsAddModalOpen(true);
  };

  useEffect(() => {
    if (!isDataReady || !isAddRequested) return;
    isAddRequested = false;
    window.history.replaceState(null, '', window.location.pathname); // so that a reload does not open it again
    openAdd();
  }, [isDataReady]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT', 'OPTION'].includes(target.tagName)) return;

      // 'N' or Ctrl/Cmd + K opens Add Transaction
      const isPlainN = (e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (isPlainN || ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K'))) {
        e.preventDefault();
        // Never over an open form, which would lose what is in it
        if (!document.querySelector('[role="dialog"]')) openAdd();
      }

      // Escape key closes modals
      if (e.key === 'Escape') {
        setIsAddModalOpen(false);
        setIsCsvModalOpen(false);
        closeExportModal();
        setTransactionToEdit(null);
        setDraft(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleEditTransaction = (tx: Transaction) => {
    setDraft(null);
    setTransactionToEdit(tx);
    setIsAddModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsAddModalOpen(false);
    setTransactionToEdit(null);
    setDraft(null);
  };

  // The page is about to reload with the other account
  if (isSwitching || (user && isAuthenticating)) {
    return (
      <div role="status" className="min-h-screen bg-canvas text-fg flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 size={28} className="animate-spin text-accent-text" aria-hidden="true" />
        <p className="text-sm font-semibold">Opening your account…</p>
      </div>
    );
  }

  // If user is neither logged in nor in offline mode, show the entry gate Login Portal
  if (!user && !isOfflineMode) {
    return <LoginPortal />;
  }

  return (
    <div className="min-h-screen bg-canvas text-fg flex flex-col lg:pl-[100px]">
      {/* Token Expired Subtle Notice */}
      {user && isTokenExpired && (
        <div role="status" className="bg-warn-soft border-b border-warn-line text-warn-text text-sm px-4 py-2 animate-fade-in">
          <div className="max-w-[1640px] mx-auto flex flex-wrap items-center gap-x-3 gap-y-1">
            <AlertTriangle size={16} aria-hidden="true" />
            <span className="font-medium">Google Sheets session expired. Changes are saving locally!</span>
            <button onClick={reconnectSync} className="min-h-[32px] font-semibold underline">
              Reconnect Sync
            </button>
          </div>
        </div>
      )}

      {storageError && <Notice tone="error" messages={[storageError]} />}
      {user && authError && <Notice tone="error" messages={[authError]} onDismiss={clearAuthError} />}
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

      {/* Offline status and undo, above the phone bar or beside the rail */}
      <div className="fixed bottom-24 mb-safe left-4 lg:bottom-6 lg:left-[7.5rem] z-30 max-w-[calc(100vw-2rem)] flex flex-col items-start gap-2">
        {isOffline && (
          <div role="status" className="px-3.5 py-2 bg-surface text-warn-text text-xs font-semibold rounded-xl border border-warn-line shadow-overlay flex items-center gap-2 animate-fade-in">
            <WifiOff size={15} aria-hidden="true" className="flex-shrink-0" />
            <span>Offline Mode — All changes save locally</span>
          </div>
        )}
        {isDataReady && undoableIds && (
          <UndoToast
            key={[...undoableIds][0]}
            message={`Deleted ${undoableIds.size} transaction${undoableIds.size === 1 ? '' : 's'}`}
            onUndo={undoDelete}
            onDismiss={dismissUndo}
          />
        )}
      </div>

      {/* Top Header */}
      <Header
        title={navLabel(activeTab)}
        onOpenAddModal={() => openAdd()}
        onNavigateToTab={(tab) => setActiveTab(tab)}
        onOpenCsvModal={() => setIsCsvModalOpen(true)}
        onManualSync={runReconciledSync}
      />

      {/* Icon rail on computers, bottom bar on phones and tablets */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenAddModal={() => openAdd()}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-[1640px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 lg:pt-3">
        {!isDataReady && !storageError && activeTab !== 'settings' && <PageSkeleton />}

        {isDataReady && activeTab === 'dashboard' && (
          <OverviewDashboard
            onOpenAddModal={() => openAdd()}
            onNavigateToTab={(tab) => setActiveTab(tab)}
            onEditTransaction={handleEditTransaction}
            onOpenDraft={(values) => openAdd(values)}
          />
        )}

        {isDataReady && activeTab === 'transactions' && (
          <TransactionList
            onOpenAddModal={() => openAdd()}
            onEditTransaction={handleEditTransaction}
            onDuplicate={(values) => openAdd(values)}
            onOpenCsvModal={() => setIsCsvModalOpen(true)}
          />
        )}

        {isDataReady && activeTab === 'accounts' && <AccountManager onOpenDraft={(values) => openAdd(values)} />}

        {isDataReady && activeTab === 'budgets' && <BudgetManager />}

        {isDataReady && activeTab === 'goals' && <GoalsManager />}

        {isDataReady && activeTab === 'recurring' && <RecurringManager onOpenDraft={(values) => openAdd(values)} onSync={runReconciledSync} />}

        {isDataReady && activeTab === 'analytics' && <AnalyticsReports />}

        {activeTab === 'settings' && <SettingsView onNavigateToTab={setActiveTab} />}
      </main>

      {/* Footer */}
      <footer className="border-t border-line py-5 pb-28 lg:pb-5 text-xs text-fg-subtle">
        <div className="max-w-[1640px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© {new Date().getFullYear()} TrackWise — Private, Fast, Client-Side Expense Tracker</p>
          <LegalLinks />
        </div>
      </footer>

      {/* Global Transaction Modal */}
      <TransactionModal
        isOpen={isAddModalOpen && isDataReady}
        onClose={handleCloseModal}
        transactionToEdit={transactionToEdit}
        draft={draft}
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
    <AppLockGate>
      <GoogleAuthProvider>
        <ExpenseProvider>
          <MainApp />
        </ExpenseProvider>
      </GoogleAuthProvider>
    </AppLockGate>
  );
}

export default App;
