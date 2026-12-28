import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Fingerprint, Loader2, Wallet } from 'lucide-react';
import { checkBiometrics, checkPin, PIN_PATTERN, readLock } from '../../services/appLock';
import { disconnectAndClearLocalData } from '../../services/disconnect';
import { activeAccountId, AUTH_STORAGE_KEYS, readAccounts } from '../../services/savedAccounts';
import { Dialog } from '../common/Dialog';
import { useEscape } from '../common/useEscape';
import { PinField } from './PinField';
import { useLockWait, waitText } from './useLockWait';

const EraseDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [isSure, setIsSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isSignedIn = Boolean(activeAccountId()) || readAccounts().length > 0;

  const erase = async () => {
    setBusy(true);
    setError('');
    try {
      await disconnectAndClearLocalData(isSignedIn, localStorage.getItem(AUTH_STORAGE_KEYS.TOKEN));
    } catch (err) {
      console.error('[TrackWise] Could not erase the data:', err);
      setBusy(false);
      setError('The data could not be erased. Close other TrackWise tabs and try again.');
    }
  };

  return (
    <Dialog title="Forgot your PIN?" onClose={onClose} busy={busy}>
      <div className="space-y-3 text-sm text-fg-muted">
        <p>A PIN cannot be recovered. To use TrackWise again, erase it on this device and start over.</p>
        <p>
          {isSignedIn
            ? 'Sign in again afterwards and everything in your Google Sheet comes back. Changes that have not synced, and data entered without signing in, will be lost. TrackWise also loses access to every Google account signed in here, so your other devices may ask you to sign in again.'
            : 'You are not signed in to Google, so your data is only on this device. It will be lost for good, unless you have a backup file to restore.'}
        </p>
        <label className="flex items-start gap-2.5 font-medium text-fg">
          <input type="checkbox" checked={isSure} onChange={(e) => setIsSure(e.target.checked)} className="mt-0.5 w-5 h-5 flex-shrink-0" />
          I understand that the data on this device will be erased
        </label>
        {error && <p role="alert" className="font-semibold text-expense-text">{error}</p>}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={busy} className="btn text-fg-muted hover:bg-muted">Cancel</button>
        <button type="button" onClick={erase} disabled={!isSure || busy} className="btn bg-expense hover:bg-expense-hover text-white">
          {busy && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
          Erase this device
        </button>
      </div>
    </Dialog>
  );
};

/** Covers everything. The rest of the page is hidden with CSS, so a half-filled form is still there afterwards. */
export const LockScreen: React.FC<{ onUnlock: () => void }> = ({ onUnlock }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [isErasing, setIsErasing] = useState(false);
  const { seconds, recheck } = useLockWait();
  const hasFingerprint = Boolean(readLock()?.credentialId);
  const asking = useRef<AbortController | null>(null);
  useEscape(() => {}); // Escape must not close a dialog hidden underneath

  const askFingerprint = async (isAutomatic: boolean) => {
    asking.current?.abort();
    const controller = new AbortController();
    asking.current = controller;
    setError('');
    const ok = await checkBiometrics(controller.signal);
    if (controller.signal.aborted) return;
    if (ok) onUnlock();
    else if (!isAutomatic) setError('That did not work. Try again, or enter your PIN.');
  };

  // Offers the fingerprint by itself, as soon as someone is looking
  useEffect(() => {
    if (!hasFingerprint) return;
    const ask = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', ask);
      void askFingerprint(true);
    };
    document.addEventListener('visibilitychange', ask);
    ask();
    return () => {
      document.removeEventListener('visibilitychange', ask);
      asking.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!PIN_PATTERN.test(pin) || checking || seconds > 0) return;
    setChecking(true);
    const ok = await checkPin(pin);
    setChecking(false);
    if (ok) return onUnlock();
    setPin('');
    setError('Wrong PIN. Try again.');
    recheck();
    document.getElementById('unlock-pin')?.focus();
  };

  return createPortal(
    <div className="app-lock fixed inset-0 z-[100000] overflow-y-auto bg-hero text-hero-fg">
      <main aria-labelledby="lock-title" className="min-h-full flex flex-col items-center justify-center gap-6 p-6 pt-safe pb-safe">
        <div className="text-center">
          <span className="mx-auto mb-4 w-16 h-16 rounded-2xl bg-hero-gold text-hero flex items-center justify-center">
            <Wallet size={32} aria-hidden="true" />
          </span>
          <h1 id="lock-title" className="text-2xl font-bold tracking-tight">TrackWise is locked</h1>
        </div>

        <form onSubmit={submit} className="w-full max-w-xs p-5 rounded-3xl bg-surface text-fg shadow-overlay space-y-3">
          <PinField id="unlock-pin" label="Enter your PIN" value={pin} onChange={setPin} autoFocus describedBy="unlock-message" />
          <p id="unlock-message" role="alert" className="min-h-[1.25rem] text-sm font-medium text-expense-text">
            {seconds > 0 ? waitText(seconds) : error}
          </p>
          <button type="submit" disabled={!PIN_PATTERN.test(pin) || checking || seconds > 0} className="btn btn-primary w-full">
            {checking && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            Unlock
          </button>
          {hasFingerprint && (
            <button type="button" onClick={() => askFingerprint(false)} className="btn btn-secondary w-full">
              <Fingerprint size={17} aria-hidden="true" />
              Use fingerprint or face
            </button>
          )}
        </form>

        <button type="button" onClick={() => setIsErasing(true)} className="on-hero min-h-[44px] px-3 text-sm font-semibold text-hero-muted underline">
          Forgot your PIN?
        </button>
      </main>
      <div className="text-fg">{isErasing && <EraseDialog onClose={() => setIsErasing(false)} />}</div>
    </div>,
    document.body
  );
};
