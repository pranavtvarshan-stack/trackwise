import React, { useState } from 'react';
import {
  Wallet,
  ShieldCheck,
  FileSpreadsheet,
  WifiOff,
  ArrowRight,
  AlertCircle,
  Loader2,
  X,
  Smartphone,
} from 'lucide-react';
import { useGoogleAuth } from '../../context/GoogleAuthContext';
import { GOOGLE_PERMISSIONS_URL } from '../../config/appConfig';
import { clearDisconnectResult, readDisconnectResult } from '../../services/disconnect';
import { LegalLinks } from '../legal/LegalLinks';
import { AccountAvatar } from '../common/AccountAvatar';
import { Brand } from '../layout/Brand';

export const LoginPortal: React.FC = () => {
  const {
    loginWithGoogle,
    continueOffline,
    isAuthenticating,
    authError,
    clearAuthError,
    accounts,
    switchAccount,
    addAccount,
  } = useGoogleAuth();

  const [disconnectResult, setDisconnectResult] = useState(readDisconnectResult);
  const [showIosTip, setShowIosTip] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
    const isStandalone = (window.navigator as any).standalone === true;
    return isIos && !isStandalone && !localStorage.getItem('trackwise_dismiss_ios_tip');
  });

  const handleDismissIosTip = () => {
    try {
      localStorage.setItem('trackwise_dismiss_ios_tip', 'true');
    } catch {}
    setShowIosTip(false);
  };

  return (
    <div className="min-h-screen bg-canvas text-fg flex flex-col justify-between p-4 sm:p-6 lg:p-8">
      <div className="max-w-6xl w-full mx-auto pt-safe">
        <Brand />
      </div>

      {/* Main Login Card */}
      <div className="max-w-md w-full mx-auto my-auto py-8 z-10">
        <div className="card p-6 sm:p-8 text-center overflow-hidden animate-fade-in">
          <div className="relative overflow-hidden -mx-6 sm:-mx-8 -mt-6 sm:-mt-8 mb-6 px-6 py-8 bg-hero text-hero-fg">
            <span aria-hidden="true" className="absolute -right-12 -top-16 w-44 h-44 rounded-full bg-hero-line/60" />
            <span aria-hidden="true" className="absolute -left-8 -bottom-10 w-24 h-24 rounded-full border-[14px] border-hero-gold/25" />
            <div className="relative w-14 h-14 rounded-2xl bg-hero-gold text-hero mx-auto flex items-center justify-center mb-4">
              <Wallet className="w-7 h-7" aria-hidden="true" />
            </div>
            <h1 className="relative text-2xl sm:text-3xl font-bold tracking-tight">Welcome to TrackWise</h1>
            <p className="relative mt-2 text-sm text-hero-muted leading-relaxed">
              Your personal wealth manager with real-time Google Sheets backup & offline capabilities.
            </p>
          </div>

          {/* Feature Highlights */}
          <div className="space-y-2.5 mb-6 text-left">
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-tile-mint text-sm">
              <div className="p-2 rounded-xl bg-surface text-fg flex-shrink-0">
                <FileSpreadsheet size={15} />
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-fg">Google Sheets Sync</p>
                <p className="text-xs text-fg-muted">Automatic backup to your private Google Drive</p>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-2xl bg-tile-sky text-sm">
              <div className="p-2 rounded-xl bg-surface text-fg flex-shrink-0">
                <ShieldCheck size={15} />
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-fg">100% Client-Side Privacy</p>
                <p className="text-xs text-fg-muted">No 3rd-party servers; direct browser-to-Drive sync</p>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-2xl bg-tile-butter text-sm">
              <div className="p-2 rounded-xl bg-surface text-fg flex-shrink-0">
                <WifiOff size={15} />
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-fg">Offline-First Engine</p>
                <p className="text-xs text-fg-muted">Track expenses anytime, syncs when reconnected</p>
              </div>
            </div>
          </div>

          {/* Helpful iOS Safari Tip Banner (Subtle & Dismissible) */}
          {showIosTip && (
            <div className="mb-4 p-3 rounded-2xl bg-accent-soft border border-accent-line text-left flex items-start gap-2.5 animate-fade-in">
              <div className="p-1.5 rounded-lg bg-accent text-white flex-shrink-0 mt-0.5">
                <Smartphone size={13} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-accent-text">iPhone Tip: Add to Home Screen</p>
                <p className="text-xs text-accent-text leading-relaxed mt-0.5">
                  Tap <strong>Share ➔ &quot;Add to Home Screen&quot;</strong> for the best app experience, and sign in directly inside the installed app!
                </p>
              </div>
              <button
                type="button"
                onClick={handleDismissIosTip}
                className="text-accent-text hover:text-accent-text p-0.5 transition-colors flex-shrink-0 cursor-pointer"
                aria-label="Dismiss tip"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {disconnectResult && (
            <div
              role="status"
              className={`mb-4 p-3 rounded-xl border text-left flex items-start gap-2.5 text-xs leading-relaxed ${
                disconnectResult === 'done'
                  ? 'bg-income-soft border-income-line text-income-text'
                  : 'bg-warn-soft border-warn-line text-warn-text'
              }`}
            >
              <p className="flex-1">
                {disconnectResult === 'done' ? (
                  'All TrackWise data in this browser has been erased.'
                ) : (
                  <>
                    All TrackWise data in this browser has been erased, but Google did not confirm that access was
                    removed. Please remove TrackWise in your{' '}
                    <a href={GOOGLE_PERMISSIONS_URL} target="_blank" rel="noreferrer" className="font-semibold underline">
                      Google Account permissions
                    </a>
                    .
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  clearDisconnectResult();
                  setDisconnectResult(null);
                }}
                aria-label="Dismiss"
                className="flex-shrink-0"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Inline Error Message */}
          {authError && (
            <div className="mb-4 p-3 rounded-xl bg-expense-soft border border-expense-line text-left flex items-start gap-2.5 animate-fade-in">
              <AlertCircle size={15} className="text-expense-text flex-shrink-0 mt-0.5" />
              <p className="text-xs text-expense-text flex-1 leading-relaxed">
                {authError}
              </p>
              <button
                type="button"
                onClick={clearAuthError}
                className="text-expense-text hover:text-expense-text transition-colors flex-shrink-0 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Primary Action: Google Sign In (Direct Redirect + PKCE S256) */}
          <div className="space-y-3">
            {accounts.length > 0 && (
              <div className="text-left">
                <p className="mb-2 text-sm font-semibold text-fg">Choose an account</p>
                <ul className="rounded-2xl border border-line divide-y divide-line overflow-hidden">
                  {accounts.map((account) => (
                    <li key={account.id}>
                      <button
                        type="button"
                        onClick={() => switchAccount(account.id)}
                        disabled={isAuthenticating}
                        className="w-full min-h-[56px] px-4 py-2.5 flex items-center gap-3 text-left hover:bg-muted transition-colors"
                      >
                        <AccountAvatar user={account} className="w-9 h-9 text-sm" />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-fg truncate">{account.name}</span>
                          <span className="block text-xs text-fg-subtle truncate">{account.email}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <button
              onClick={accounts.length > 0 ? addAccount : loginWithGoogle}
              disabled={isAuthenticating}
              className="w-full flex items-center justify-center gap-3 px-5 py-3.5 bg-surface hover:bg-muted disabled:opacity-70 disabled:cursor-wait text-fg font-semibold text-sm rounded-full border border-line-strong transition-colors cursor-pointer"
            >
              {isAuthenticating ? (
                <>
                  <Loader2 size={18} className="animate-spin text-accent-text" />
                  <span>Connecting to Google Drive...</span>
                </>
              ) : (
                <>
                  {/* Google G Logo */}
                  <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span>{accounts.length > 0 ? 'Use another Google account' : 'Sign in with Google'}</span>
                  <ArrowRight size={15} className="text-fg-subtle ml-auto" />
                </>
              )}
            </button>

            {/* Secondary Action: Continue Offline */}
            <button
              onClick={continueOffline}
              disabled={isAuthenticating}
              className="btn text-fg-muted hover:text-fg hover:bg-muted w-full"
            >
              Continue Offline (Local Storage Only)
            </button>
          </div>
        </div>
      </div>

      {/* Footer Security Guarantee */}
      <div className="max-w-md w-full mx-auto text-center z-10 pb-safe">
        <p className="text-xs text-fg-subtle flex items-center justify-center gap-1.5 font-medium">
          <ShieldCheck size={13} className="text-income-text" />
          <span>Local-First Architecture • You control 100% of your data</span>
        </p>
        <LegalLinks className="mt-3 justify-center text-fg-subtle" />
      </div>
    </div>
  );
};
