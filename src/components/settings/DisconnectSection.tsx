import React, { useState } from 'react';
import { Loader2, Unplug } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { useGoogleAuth } from '../../context/GoogleAuthContext';
import { disconnectAndClearLocalData } from '../../services/disconnect';
import { Dialog } from '../common/Dialog';

export const DisconnectSection: React.FC = () => {
  const { exportJSON } = useExpense();
  const { user, accessToken, accounts } = useGoogleAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    setIsWorking(true);
    setError(null);
    try {
      await disconnectAndClearLocalData(Boolean(user) || accounts.length > 0, accessToken);
    } catch (err) {
      console.error('[TrackWise] Could not clear local data:', err);
      setIsWorking(false);
      setError('Your local data could not be erased. Close other TrackWise tabs, reload this page and try again.');
    }
  };

  return (
    <div className="pt-5 border-t border-line flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
      <div>
        <h4 className="text-sm font-semibold text-expense-text">Disconnect Google &amp; Clear Local Data</h4>
        <p className="text-xs text-fg-muted">
          Remove TrackWise's access to your Google account and erase everything it stored in this browser.
        </p>
      </div>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="btn w-full sm:w-auto flex-shrink-0 bg-expense hover:bg-expense-hover text-white"
      >
        <Unplug size={14} />
        <span>Disconnect Google &amp; Clear Local Data</span>
      </button>

      {isOpen && (
        <Dialog title="Disconnect and clear local data?" onClose={() => setIsOpen(false)} busy={isWorking}>
          <div className="text-xs text-fg-muted space-y-2.5 leading-relaxed">
            <p>This will:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                {accounts.length > 1
                  ? `remove TrackWise's access to all ${accounts.length} Google accounts signed in here, on every device`
                  : "remove TrackWise's access to your Google account, on every device"}
              </li>
              <li>erase all TrackWise data in this browser, for everyone who has used it here</li>
            </ul>
            <p>
              {user
                ? 'Your Google Sheet and receipt files stay in your Drive. Changes that have not synced yet will be lost.'
                : 'Your data is only in this browser, so this deletes it for good unless you have a backup.'}
            </p>
            <button type="button" onClick={exportJSON} className="min-h-[36px] font-semibold text-accent-text underline">
              Download a backup first
            </button>
            {error && (
              <p role="alert" className="font-semibold text-expense-text">
                {error}
              </p>
            )}
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              disabled={isWorking}
              className="btn text-fg-muted hover:text-fg hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isWorking}
              className="btn bg-expense hover:bg-expense-hover text-white"
            >
              {isWorking && <Loader2 size={13} className="animate-spin" />}
              <span>{isWorking ? 'Clearing…' : 'Disconnect and clear'}</span>
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
};
