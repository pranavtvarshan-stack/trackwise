import React, { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { clearDataAfterCrash } from '../../services/disconnect';
import { downloadEmergencyBackup } from '../../utils/backup';
import { useConfirm } from './useConfirm';

/**
 * Backup and reset for the crash screen. It reads storage directly and uses no app
 * context, because the app around it has stopped working.
 */
export const CrashRecovery: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { ask, dialog } = useConfirm();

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
    const message = saved
      ? 'Erase all TrackWise data on this device? Make sure you can open the backup file first.'
      : 'You have not downloaded a backup. Erase all TrackWise data on this device anyway?';
    ask({
      title: 'Erase all data?',
      message,
      confirmLabel: 'Erase',
      onConfirm: () => void run(clearDataAfterCrash, 'The data could not be erased. Close other TrackWise tabs and try again.'),
    });
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="w-full sm:w-auto flex items-center justify-center gap-2 px-3 py-2.5 border border-line hover:bg-muted text-fg-muted text-xs font-medium rounded-xl transition-colors whitespace-nowrap"
      >
        <Trash2 size={14} className="text-expense-text" />
        <span>Clear Cache & Data</span>
      </button>
    );
  }

  return (
    <div className="w-full text-left border border-line rounded-xl p-4 space-y-3">
      {dialog}
      <p className="text-xs text-fg-muted">
        If reloading does not help, you can erase the TrackWise data on this device and start again. Changes that have
        not synced to Google Sheets will be lost, so download a backup first. You can restore it in Settings.
      </p>
      <button
        onClick={backUp}
        disabled={busy}
        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-income hover:bg-income-hover disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors"
      >
        <Download size={16} />
        <span>Download JSON Backup</span>
      </button>
      {saved && <p role="status" className="text-xs font-medium text-income-text">{saved}</p>}
      {error && <p role="alert" className="text-xs font-medium text-expense-text">{error}</p>}
      <button
        onClick={erase}
        disabled={busy}
        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 border border-expense-line text-expense-text hover:bg-expense-soft disabled:opacity-50 text-sm font-semibold rounded-xl transition-colors"
      >
        <Trash2 size={16} />
        <span>Erase data and reload</span>
      </button>
    </div>
  );
};
