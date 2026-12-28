import React from 'react';
import { ExternalLink, FileSpreadsheet, LogOut, RefreshCw, UserPlus } from 'lucide-react';
import { useGoogleAuth } from '../../context/GoogleAuthContext';
import { AccountAvatar } from '../common/AccountAvatar';
import { useEscape } from '../common/useEscape';

interface AccountMenuProps {
  isSyncing: boolean;
  onSync: () => void;
  onClose: () => void;
}

const ROW = 'w-full min-h-[44px] text-left px-4 py-2.5 flex items-center gap-3 text-fg font-medium transition-colors';

/** Everything about the Google account: who is signed in, their Sheet, and the other accounts. */
export const AccountMenu: React.FC<AccountMenuProps> = ({ isSyncing, onSync, onClose }) => {
  const { user, accounts, switchAccount, addAccount, logout, logoutAll, syncInfo } = useGoogleAuth();
  useEscape(onClose);
  if (!user) return null;
  const others = accounts.filter((a) => a.id !== user.id);
  const andClose = (action: () => void) => () => {
    onClose();
    action();
  };

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute max-sm:fixed right-0 max-sm:inset-x-4 mt-2 sm:w-80 max-h-[calc(100dvh-6rem)] overflow-y-auto bg-surface rounded-2xl shadow-overlay border border-line z-50 text-sm animate-fade-in divide-y divide-line">
        <div className="px-4 py-4 flex items-center gap-3">
          <AccountAvatar user={user} className="w-11 h-11 text-base" />
          <div className="min-w-0">
            <p className="font-semibold text-fg truncate">{user.name}</p>
            <p className="text-xs text-fg-subtle truncate">{user.email}</p>
          </div>
        </div>

        <div className="py-1">
          {syncInfo.spreadsheetUrl && (
            <a href={syncInfo.spreadsheetUrl} target="_blank" rel="noreferrer" className={`${ROW} hover:bg-muted`}>
              <FileSpreadsheet size={16} className="text-income-text" aria-hidden="true" />
              <span>Open Google Sheet</span>
              <ExternalLink size={13} className="text-fg-subtle ml-auto" aria-hidden="true" />
            </a>
          )}
          <button type="button" onClick={onSync} disabled={isSyncing} className={`${ROW} hover:bg-muted`}>
            <RefreshCw size={16} className={`text-accent-text ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Sync Now</span>
          </button>
        </div>

        <div className="py-1">
          {others.length > 0 && <p className="px-4 pt-2 pb-1 text-xs font-semibold text-fg-subtle">Switch account</p>}
          {others.map((account) => (
            <button
              key={account.id}
              type="button"
              onClick={andClose(() => switchAccount(account.id))}
              aria-label={`Switch to ${account.name}, ${account.email}`}
              className={`${ROW} hover:bg-muted`}
            >
              <AccountAvatar user={account} className="w-8 h-8 text-xs" />
              <span className="min-w-0">
                <span className="block truncate">{account.name}</span>
                <span className="block text-xs font-normal text-fg-subtle truncate">{account.email}</span>
              </span>
            </button>
          ))}
          <button type="button" onClick={andClose(addAccount)} className={`${ROW} hover:bg-muted`}>
            <UserPlus size={16} className="text-accent-text" aria-hidden="true" />
            <span>Add another account</span>
          </button>
        </div>

        <div className="py-1">
          <button type="button" onClick={andClose(logout)} className={`${ROW} hover:bg-expense-soft !text-expense-text`}>
            <LogOut size={16} aria-hidden="true" />
            <span>Sign Out</span>
          </button>
          {others.length > 0 && (
            <button
              type="button"
              onClick={andClose(logoutAll)}
              className={`${ROW} hover:bg-expense-soft !text-expense-text`}
            >
              <LogOut size={16} aria-hidden="true" />
              <span>Sign out of all accounts</span>
            </button>
          )}
        </div>
      </div>
    </>
  );
};
