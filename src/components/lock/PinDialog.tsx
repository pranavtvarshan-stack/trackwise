import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { checkPin, PIN_PATTERN, removeLock, setPin } from '../../services/appLock';
import { Dialog } from '../common/Dialog';
import { PinField } from './PinField';
import { useLockWait, waitText } from './useLockWait';

export type PinDialogMode = 'create' | 'change' | 'remove';

const TITLES: Record<PinDialogMode, string> = { create: 'Turn on app lock', change: 'Change PIN', remove: 'Turn off app lock' };
const ACTIONS: Record<PinDialogMode, string> = { create: 'Turn on', change: 'Change PIN', remove: 'Turn off' };

/** Turns the lock on or off, or changes the PIN. */
export const PinDialog: React.FC<{ mode: PinDialogMode; onClose: () => void }> = ({ mode, onClose }) => {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { seconds, recheck } = useLockWait();
  const asksCurrent = mode !== 'create';
  const asksNew = mode !== 'remove';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (asksNew && !PIN_PATTERN.test(next)) return setError('Choose a PIN with 4 to 8 digits.');
    if (asksNew && next !== repeat) return setError('The two PINs are not the same.');
    setBusy(true);
    setError('');
    try {
      if (asksCurrent && !(await checkPin(current))) {
        setCurrent('');
        setError('The current PIN is wrong.');
        recheck();
        return;
      }
      if (asksNew) await setPin(next);
      else removeLock();
      onClose();
    } catch (err) {
      console.error('[TrackWise] App lock:', err);
      setError('That could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  };

  // Outside the header, which would otherwise keep it under the menu
  return createPortal(
    <Dialog title={TITLES[mode]} onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        {asksCurrent && <PinField id="pin-current" label="Current PIN" value={current} onChange={setCurrent} autoFocus />}
        {asksNew && (
          <>
            <PinField id="pin-new" label="New PIN (4 to 8 digits)" value={next} onChange={setNext} autoFocus={!asksCurrent} />
            <PinField id="pin-repeat" label="Enter it again" value={repeat} onChange={setRepeat} />
          </>
        )}
        {mode === 'create' && (
          <p className="text-xs text-fg-muted">
            Remember it: a forgotten PIN cannot be recovered. You would have to erase TrackWise on this device and start again.
          </p>
        )}
        {(error || seconds > 0) && (
          <p role="alert" className="text-sm font-medium text-expense-text">{seconds > 0 ? waitText(seconds) : error}</p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="btn text-fg-muted hover:bg-muted">Cancel</button>
          <button
            type="submit"
            disabled={busy || (asksCurrent && seconds > 0)}
            className={mode === 'remove' ? 'btn bg-expense hover:bg-expense-hover text-white' : 'btn btn-primary'}
          >
            {busy && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            {ACTIONS[mode]}
          </button>
        </div>
      </form>
    </Dialog>,
    document.body
  );
};
