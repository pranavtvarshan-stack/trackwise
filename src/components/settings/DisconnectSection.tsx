import React, { useState } from 'react';
import { Loader2, Unplug } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { useGoogleAuth } from '../../context/GoogleAuthContext';
import { disconnectAndClearLocalData } from '../../services/disconnect';
import { Dialog } from '../common/Dialog';

export const DisconnectSection: React.FC = () => {
  const { exportJSON } = useExpense();
  const { user, accessToken } = useGoogleAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    setIsWorking(true);
    setError(null);
    try {
      await disconnectAndClearLocalData(Boolean(user), accessToken);
    } catch (err) {
      console.error('[TrackWise] Could not clear local data:', err);
      setIsWorking(false);
      setError('Your local data could not be erased. Close other TrackWise tabs, reload this page and try again.');
    }
  };

  return (
    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
      <div>
        <h4 className="text-xs font-bold text-rose-700 dark:text-rose-400">Disconnect Google &amp; Clear Local Data</h4>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Remove TrackWise's access to your Google account and erase everything it stored in this browser.
        </p>
      </div>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="flex-shrink-0 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 transition"
      >
        <Unplug size={14} />
        <span>Disconnect Google &amp; Clear Local Data</span>
      </button>

      {isOpen && (
        <Dialog title="Disconnect and clear local data?" onClose={() => setIsOpen(false)} busy={isWorking}>
          <div className="text-xs text-slate-600 dark:text-slate-300 space-y-2.5 leading-relaxed">
            <p>This will:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>remove TrackWise's access to your Google account, on every device</li>
              <li>erase all TrackWise data in this browser, for everyone who has used it here</li>
            </ul>
            <p>
              {user
                ? 'Your Google Sheet and receipt files stay in your Drive. Changes that have not synced yet will be lost.'
                : 'Your data is only in this browser, so this deletes it for good unless you have a backup.'}
            </p>
            <button type="button" onClick={exportJSON} className="font-bold text-indigo-600 dark:text-indigo-400 underline">
              Download a backup first
            </button>
            {error && (
              <p role="alert" className="font-semibold text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              disabled={isWorking}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isWorking}
              className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl flex items-center gap-1.5 disabled:opacity-60"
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
