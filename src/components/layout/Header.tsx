import React, { useRef, useState } from 'react';
import { 
  Plus, 
  Download, 
  Upload, 
  Bell, 
  Eye,
  EyeOff,
  Zap,
  Sun,
  Moon,
  RefreshCw,
  Check,
  AlertTriangle,
  ExternalLink,
  LogOut,
  FileSpreadsheet
} from 'lucide-react';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { useGoogleAuth } from '../../context/GoogleAuthContext';
import { Brand } from './Brand';

interface HeaderProps {
  title: string;
  onOpenAddModal: () => void;
  onOpenQuickEntry: () => void;
  onNavigateToTab: (tab: string) => void;
  onOpenCsvModal: () => void;
  onManualSync: () => Promise<boolean>;
}

export const Header: React.FC<HeaderProps> = ({ title, onOpenAddModal, onOpenQuickEntry, onNavigateToTab, onOpenCsvModal, onManualSync }) => {
  const { 
    recurring, 
    exportJSON, 
    exportCSV, 
    importJSON,
    isDark,
    toggleTheme,
    settings,
    updateSettings
  } = useExpense();

  const {
    user,
    syncInfo,
    reconnectSync,
    isTokenExpired,
    loginWithGoogle,
    logout
  } = useGoogleAuth();

  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [manualSyncing, setManualSyncing] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setAvatarError(false);
  }, [user?.picture]);

  // Check how many recurring bills are due today or overdue
  const today = format(new Date(), 'yyyy-MM-dd');
  const dueRecurring = recurring.filter(r => r.active && r.nextDueDate <= today);

  const hasSyncProblem = user !== null && (isTokenExpired || syncInfo.syncState === 'token_expired' || syncInfo.syncState === 'error');

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        if (content) {
          const success = importJSON(content);
          if (success) {
            alert('Data imported successfully!');
          } else {
            alert('Failed to parse backup JSON file.');
          }
        }
      };
      reader.readAsText(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleManualSync = async () => {
    setManualSyncing(true);
    try {
      await onManualSync();
    } catch (err) {
      console.error('Manual sync failed:', err);
    } finally {
      setManualSyncing(false);
      setShowUserMenu(false);
    }
  };

  return (
    <header className="sticky top-0 z-20 bg-canvas pt-safe">
      <div className="max-w-[1640px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-2 h-16 lg:h-20">
          <Brand className="lg:hidden flex-1 min-w-0" />
          <span className="hidden lg:block text-2xl font-bold tracking-tight text-fg">{title}</span>

          {/* Right Action Items */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            {/* Currency Indicator */}
            <div 
              className="hidden sm:flex items-center gap-1 px-1 text-fg-muted text-xs font-semibold select-none"
              title={`Currency: ${settings.currency.name}`}
            >
              {settings.currency.symbol !== settings.currency.code && <span>{settings.currency.symbol}</span>}
              <span className="tracking-wide">{settings.currency.code}</span>
            </div>

            {/* Google Sheets Sync Pill / Indicator */}
            {user ? (
              <>
                {syncInfo.syncState === 'syncing' || manualSyncing ? (
                  <div className="flex items-center gap-1 h-10 px-3 rounded-full bg-accent-soft border border-accent-line text-accent-text text-xs font-semibold">
                    <RefreshCw size={12} className="animate-spin text-accent-text" />
                    <span className="hidden sm:inline">Syncing...</span>
                  </div>
                ) : isTokenExpired || syncInfo.syncState === 'token_expired' ? (
                  <button
                    onClick={reconnectSync}
                    className="flex items-center gap-1 h-10 px-3 rounded-full bg-warn-soft border border-warn-line text-warn-text text-xs font-semibold transition-colors hover:bg-warn-soft"
                    title="Google Token Expired. Tap to reconnect Google Sheets sync"
                  >
                    <AlertTriangle size={12} className="text-warn-text" />
                    <span className="max-[359px]:sr-only">Reconnect</span>
                  </button>
                ) : syncInfo.syncState === 'error' ? (
                  <button
                    onClick={handleManualSync}
                    className="flex items-center gap-1 h-10 px-3 rounded-full bg-expense-soft border border-expense-line text-expense-text text-xs font-semibold transition-colors hover:bg-expense-soft"
                    title={`${syncInfo.errorMessage || 'Google Sheets sync failed.'} Tap to try again.`}
                  >
                    <AlertTriangle size={12} />
                    <span className="max-[359px]:sr-only">Not synced</span>
                  </button>
                ) : !syncInfo.lastSyncedAt ? null : (
                  <div 
                    className="hidden lg:flex items-center gap-1 px-2.5 py-1 rounded-full bg-income-soft text-income-text text-xs font-semibold"
                    title={`Google Sheet Synced at ${new Date(syncInfo.lastSyncedAt).toLocaleTimeString()}`}
                  >
                    <Check size={12} className="text-income-text" />
                    <span>Synced</span>
                  </div>
                )}

                {/* User Profile Dropdown Button */}
                <div className="relative">
                  <button
                    onClick={() => setShowUserMenu(!showUserMenu)}
                    className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface border border-line hover:bg-muted transition-colors"
                    aria-label="Google account"
                    aria-expanded={showUserMenu}
                    title={`${user.name} (${user.email})`}
                  >
                    {user.picture && !avatarError ? (
                      <img
                        src={user.picture}
                        alt={user.name}
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarError(true)}
                        className="w-7 h-7 rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-accent text-white font-semibold text-xs flex items-center justify-center">
                        {user.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </button>

                  {showUserMenu && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowUserMenu(false)} />
                      <div className="absolute right-0 mt-2 w-64 bg-surface rounded-xl shadow-overlay border border-line py-1.5 z-50 text-sm animate-fade-in divide-y divide-line">
                        {/* User Identity Header */}
                        <div className="px-4 py-2">
                          <p className="font-semibold text-fg truncate">{user.name}</p>
                          <p className="text-xs text-fg-subtle truncate">{user.email}</p>
                        </div>

                        {/* Actions */}
                        <div className="py-1">
                          {syncInfo.spreadsheetUrl && (
                            <a
                              href={syncInfo.spreadsheetUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="w-full text-left px-4 py-3 hover:bg-accent-soft flex items-center gap-2.5 text-fg font-medium transition-colors"
                            >
                              <FileSpreadsheet size={14} className="text-income-text" />
                              <span>Open Google Sheet</span>
                              <ExternalLink size={12} className="text-fg-subtle ml-auto" />
                            </a>
                          )}
                          <button
                            onClick={handleManualSync}
                            disabled={manualSyncing}
                            className="w-full text-left px-4 py-3 hover:bg-muted flex items-center gap-2.5 text-fg font-medium transition-colors"
                          >
                            <RefreshCw size={14} className={`text-accent-text ${manualSyncing ? 'animate-spin': ''}`} />
                            <span>Sync Now</span>
                          </button>
                        </div>

                        {/* Sign Out */}
                        <div className="py-1">
                          <button
                            onClick={() => {
                              logout();
                              setShowUserMenu(false);
                            }}
                            className="w-full text-left px-4 py-3 hover:bg-expense-soft flex items-center gap-2.5 text-expense-text font-medium transition-colors"
                          >
                            <LogOut size={14} />
                            <span>Sign Out</span>
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              /* Offline Mode: Sign In to Backup Button */
              <button
                onClick={loginWithGoogle}
                aria-label="Sign in to Backup"
                className="btn btn-secondary px-3"
                title="Sign in with Google to auto-sync with Google Sheets"
              >
                <svg className="w-3.5 h-3.5 flex-shrink-0" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <span className="hidden sm:inline">Sign in to Backup</span>
              </button>
            )}

            {/* Privacy: hide every amount */}
            <button
              onClick={() => updateSettings({ hideAmounts: !settings.hideAmounts })}
              aria-pressed={Boolean(settings.hideAmounts)}
              aria-label="Hide amounts"
              title={settings.hideAmounts ? 'Show amounts' : 'Hide amounts'}
              className={`inline-flex items-center justify-center flex-shrink-0 w-10 h-10 rounded-full border transition-colors ${
                settings.hideAmounts
                  ? 'bg-accent-soft border-accent-line text-accent-text'
                  : 'bg-surface border-line text-fg-muted hover:text-fg hover:bg-muted'
              }`}
            >
              {settings.hideAmounts ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
            </button>

            {/* Dark / Light Mode Toggle Button. Settings has it too, so a sync problem takes its place on phones. */}
            <button
              onClick={toggleTheme}
              className={`${hasSyncProblem ? 'hidden sm:inline-flex' : 'inline-flex'} items-center justify-center flex-shrink-0 w-10 h-10 rounded-full bg-surface border border-line text-fg-muted hover:text-fg hover:bg-muted transition-colors`}
              title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              aria-label="Toggle theme"
            >
              {isDark ? <Sun size={17} className="text-warn-text animate-fade-in" /> : <Moon size={17} className="text-fg-muted animate-fade-in" />}
            </button>

            {/* Recurring Due Alert Badge */}
            {dueRecurring.length > 0 && (
              <button
                onClick={() => onNavigateToTab('recurring')}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-full bg-warn-soft hover:bg-warn-line/60 text-warn-text border border-warn-line text-xs font-semibold transition-colors"
                aria-label={`${dueRecurring.length} bills due`}
                title={`${dueRecurring.length} bill(s) due for payment`}
              >
                <Bell size={16} className="text-warn-text" />
                <span>{dueRecurring.length}<span className="hidden sm:inline"> Due</span></span>
              </button>
            )}

            {/* Data Actions Dropdown (Export / Import) */}
            <div className="relative">
              <button
                onClick={() => setShowExportMenu(!showExportMenu)}
                className="inline-flex items-center justify-center flex-shrink-0 w-10 h-10 rounded-full bg-surface border border-line text-fg-muted hover:text-fg hover:bg-muted transition-colors"
                aria-label="Backup and export"
                aria-expanded={showExportMenu}
                title="Backup & Export Actions"
              >
                <Download size={17} />
              </button>

              {showExportMenu && (
                <>
                  <div 
                    className="fixed inset-0 z-40" 
                    onClick={() => setShowExportMenu(false)}
                  />
                  <div className="absolute right-0 mt-2 w-56 bg-surface rounded-xl shadow-overlay border border-line py-1.5 z-50 text-sm animate-fade-in divide-y divide-line">
                    <div className="py-1">
                      <button
                        onClick={() => {
                          exportCSV();
                          setShowExportMenu(false);
                        }}
                        className="w-full text-left px-4 py-3 hover:bg-accent-soft flex items-center gap-2.5 text-fg font-medium transition-colors"
                      >
                        <Download size={14} className="text-accent-text" />
                        <span>Export to CSV</span>
                      </button>
                      <button
                        onClick={() => {
                          onOpenCsvModal();
                          setShowExportMenu(false);
                        }}
                        className="w-full text-left px-4 py-3 hover:bg-income-soft flex items-center gap-2.5 text-fg font-medium transition-colors"
                      >
                        <Upload size={14} className="text-income-text" />
                        <span>Import Bank Statement (CSV)</span>
                      </button>
                    </div>
                    <div className="py-1">
                      <button
                        onClick={() => {
                          exportJSON();
                          setShowExportMenu(false);
                        }}
                        className="w-full text-left px-4 py-3 hover:bg-muted flex items-center gap-2.5 text-fg font-medium transition-colors"
                      >
                        <Download size={14} className="text-fg-subtle" />
                        <span>Export Full Backup (JSON)</span>
                      </button>
                      <button
                        onClick={() => {
                          fileInputRef.current?.click();
                          setShowExportMenu(false);
                        }}
                        className="w-full text-left px-4 py-3 hover:bg-muted flex items-center gap-2.5 text-fg font-medium transition-colors"
                      >
                        <Upload size={14} className="text-fg-subtle" />
                        <span>Restore Backup (JSON)</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleFileUpload} 
                className="hidden"
              />
            </div>

            {/* Phones reach the same box through the add button */}
            <button
              onClick={onOpenQuickEntry}
              className="btn btn-secondary hidden lg:inline-flex px-3 xl:px-4"
              aria-label="Quick entry"
              title="Type a few words or paste a bank message"
            >
              <Zap size={16} aria-hidden="true" />
              <span className="hidden xl:inline">Quick entry</span>
            </button>

            {/* Quick Add Button */}
            <button
              onClick={onOpenAddModal}
              className="btn btn-primary hidden lg:inline-flex"
              title="Add Transaction"
            >
              <Plus size={18} strokeWidth={2.5} />
              <span>Add Transaction</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
