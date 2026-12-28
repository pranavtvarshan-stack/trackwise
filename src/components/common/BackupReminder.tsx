import React, { useState } from 'react';
import { Download, ShieldAlert } from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { useGoogleAuth } from '../../context/GoogleAuthContext';
import { backupDue, readSnooze, saveSnooze } from '../../utils/backupReminder';
import { GUEST_NAMESPACE } from '../../utils/idbStorage';

/** Shown when the last backup is too long ago, or there never was one. */
export const BackupReminder: React.FC = () => {
  const { transactions, exportJSON, lastBackup } = useExpense();
  const { user } = useGoogleAuth();
  const namespace = user?.email || GUEST_NAMESPACE;
  const [, setSnoozedAt] = useState('');
  const days = backupDue({ lastBackup, snoozedAt: readSnooze(namespace), transactions, isSynced: Boolean(user), now: new Date() });
  if (days === null) return null;

  const snooze = () => {
    const now = new Date().toISOString();
    saveSnooze(namespace, now);
    setSnoozedAt(now);
  };

  return (
    <section aria-label="Backup reminder" className="p-4 rounded-2xl border border-warn-line bg-warn-soft text-warn-text flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex gap-2.5 min-w-0">
        <ShieldAlert size={18} aria-hidden="true" className="flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold">
            {lastBackup ? `Your last backup was ${days} days ago` : 'You have not downloaded a backup yet'}
          </p>
          <p className="mt-0.5 text-xs">
            {user
              ? 'Your data is in Google Sheets. A backup file also protects you if the Sheet is deleted or changed by mistake.'
              : 'Your data is only on this device. Without a backup file it is lost if the device or browser data is.'}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 flex-shrink-0">
        <button type="button" onClick={exportJSON} className="btn btn-secondary">
          <Download size={15} aria-hidden="true" />
          Download backup
        </button>
        <button type="button" onClick={snooze} className="btn text-warn-text hover:bg-warn-line/60">Later</button>
      </div>
    </section>
  );
};
