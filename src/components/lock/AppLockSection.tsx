import React, { useEffect, useState } from 'react';
import { Fingerprint, Loader2, LockKeyhole } from 'lucide-react';
import { addBiometrics, canUseAppLock, hasBiometrics, LOCK_AFTER_MINUTES, lockNow, updateLock } from '../../services/appLock';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';
import { PinDialog, PinDialogMode } from './PinDialog';
import { useAppLock } from './useAppLock';

const minutesLabel = (minutes: number) =>
  minutes === 0 ? 'Straight away' : minutes === 60 ? 'After 1 hour' : `After ${minutes} minute${minutes === 1 ? '' : 's'}`;

export const AppLockSection: React.FC = () => {
  const lock = useAppLock();
  const [mode, setMode] = useState<PinDialogMode | null>(null);
  const [hasSensor, setHasSensor] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void hasBiometrics().then(setHasSensor);
  }, []);

  const toggleFingerprint = async () => {
    setError('');
    if (lock?.credentialId) return updateLock({ credentialId: undefined });
    setIsAdding(true);
    try {
      await addBiometrics();
    } catch (err) {
      console.warn('[TrackWise] Fingerprint was not set up:', err);
      setError('The fingerprint or face was not set up. Your PIN still works.');
    }
    setIsAdding(false);
  };

  return (
    <div className="card p-5 sm:p-6 space-y-4">
      <div className="flex items-center gap-2.5 pb-3 border-b border-line">
        <LockKeyhole className="text-accent-text flex-shrink-0" size={18} aria-hidden="true" />
        <div>
          <h3 className="text-base font-semibold text-fg">App lock</h3>
          <p className="text-xs text-fg-muted">
            Asks for a PIN when TrackWise opens on this device. It covers every account here. Your data is not encrypted.
          </p>
        </div>
      </div>

      {!canUseAppLock() ? (
        <p className="text-sm text-fg-muted">This browser does not support the app lock.</p>
      ) : !lock ? (
        <button type="button" onClick={() => setMode('create')} className="btn btn-primary">Turn on app lock</button>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lock-after" className={LABEL_CLASS}>Lock after leaving the app</label>
              <select id="lock-after" value={lock.minutes} onChange={(e) => updateLock({ minutes: Number(e.target.value) })} className={FIELD_CLASS}>
                {LOCK_AFTER_MINUTES.map((m) => <option key={m} value={m}>{minutesLabel(m)}</option>)}
              </select>
            </div>
            {(hasSensor || lock.credentialId) && (
              <div>
                <span className={LABEL_CLASS}>Fingerprint or face</span>
                <button type="button" onClick={toggleFingerprint} disabled={isAdding} className="btn btn-secondary w-full">
                  {isAdding ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Fingerprint size={16} aria-hidden="true" />}
                  {lock.credentialId ? 'Turn off fingerprint' : 'Use fingerprint or face'}
                </button>
              </div>
            )}
          </div>
          {error && <p role="alert" className="text-sm font-medium text-expense-text">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={lockNow} className="btn btn-primary">Lock now</button>
            <button type="button" onClick={() => setMode('change')} className="btn btn-secondary">Change PIN</button>
            <button type="button" onClick={() => setMode('remove')} className="btn text-expense-text hover:bg-expense-soft">Turn off</button>
          </div>
        </>
      )}

      {mode && <PinDialog mode={mode} onClose={() => setMode(null)} />}
    </div>
  );
};
