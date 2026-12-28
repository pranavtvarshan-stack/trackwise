import React, { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { clearDataAfterCrash } from '../../services/disconnect';
import { downloadEmergencyBackup } from '../../utils/backup';

/**
 * Backup and reset for the crash screen. It reads storage directly and uses no app
 * context, because the app around it has stopped working.
 */
export const CrashRecovery: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (task: () => Promise<void>, failure: string) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      console.error('[TrackWise Recovery]', err);
      setError(failure);
    }
    setBusy(false);
  };

  const backUp = () =>
    run(async () => {
      const { files, transactions } = await downloadEmergencyBackup();
      setSaved(
        files === 0
          ? 'There is no saved data on this device to back up.'
          : `Backup downloaded: ${transactions} transaction${transactions === 1 ? '' : 's'} in ${files} file${files === 1 ? '' : 's'}. Check your downloads folder before erasing.`
      );
    }, 'The backup could not be created. Close other TrackWise tabs, reload the page and try again.');

  const erase = () => {
    const question = saved
      ? 'Erase all TrackWise data on this device? Make sure you can open the backup file first.'
      : 'You have not downloaded a backup. Erase all TrackWise data on this device anyway?';
    if (!window.confirm(question)) return;
    void run(clearDataAfterCrash, 'The data could not be erased. Close other TrackWise tabs and try again.');
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="w-full sm:w-auto flex items-center justify-center gap-2 px-3 py-2.5 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium rounded-xl transition whitespace-nowrap"
      >
        <Trash2 size={14} className="text-rose-500" />
        <span>Clear Cache & Data</span>
      </button>
    );
  }

  return (
    <div className="w-full text-left border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
      <p className="text-xs text-slate-600 dark:text-slate-300">
        If reloading does not help, you can erase the TrackWise data on this device and start again. Changes that have
        not synced to Google Sheets will be lost, so download a backup first. You can restore it in Settings.
      </p>
      <button
        onClick={backUp}
        disabled={busy}
        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition"
      >
        <Download size={16} />
        <span>Download JSON Backup</span>
      </button>
      {saved && <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{saved}</p>}
      {error && <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">{error}</p>}
      <button
        onClick={erase}
        disabled={busy}
        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 text-sm font-semibold rounded-xl transition"
      >
        <Trash2 size={16} />
        <span>Erase data and reload</span>
      </button>
    </div>
  );
};
