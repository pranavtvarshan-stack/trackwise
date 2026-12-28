import { GoogleUser } from '../types';

export const AUTH_STORAGE_KEYS = {
  USER: 'trackwise_auth_user',
  TOKEN: 'trackwise_auth_token',
  EXPIRES_AT: 'trackwise_auth_expires_at',
  OFFLINE_MODE: 'trackwise_offline_mode',
  CUSTOM_CLIENT_ID: 'trackwise_custom_google_client_id',
  SHEET_ID: 'trackwise_sheet_id',
  SHEET_URL: 'trackwise_sheet_url',
  LAST_SYNC: 'trackwise_last_sync',
  OAUTH_STATE: 'trackwise_oauth_state',
  ACCOUNTS: 'trackwise_saved_accounts',
};

/** A person signed in on this device. Each has their own data, Google Sheet and session cookie. */
export interface SavedAccount extends GoogleUser {
  sheetId?: string;
  sheetUrl?: string;
  lastSync?: string;
}

interface Session {
  token: string;
  expiresAt: number;
}

const SHEET_FIELDS = [
  ['sheetId', AUTH_STORAGE_KEYS.SHEET_ID],
  ['sheetUrl', AUTH_STORAGE_KEYS.SHEET_URL],
  ['lastSync', AUTH_STORAGE_KEYS.LAST_SYNC],
] as const;

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}

export function readAccounts(): SavedAccount[] {
  const saved = read<SavedAccount[]>(AUTH_STORAGE_KEYS.ACCOUNTS);
  return Array.isArray(saved) ? saved.filter((a) => a?.id && a.email) : [];
}

function writeAccounts(accounts: SavedAccount[]): void {
  localStorage.setItem(AUTH_STORAGE_KEYS.ACCOUNTS, JSON.stringify(accounts));
}

/** Whose account is open. Another tab may have changed this since the page loaded. */
export function activeAccountId(): string | null {
  return read<GoogleUser>(AUTH_STORAGE_KEYS.USER)?.id ?? null;
}

/** Adds an account to the list, or updates it. */
export function saveAccount(account: SavedAccount): void {
  const accounts = readAccounts();
  const at = accounts.findIndex((a) => a.id === account.id);
  if (at === -1) accounts.push(account);
  else accounts[at] = { ...accounts[at], ...account };
  writeAccounts(accounts);
}

/** Saves the open account and its Sheet, so that it can be opened again later. */
export function rememberActiveAccount(): void {
  const user = read<GoogleUser>(AUTH_STORAGE_KEYS.USER);
  if (!user?.id || !user.email) return;
  const account: SavedAccount = { id: user.id, name: user.name, email: user.email, picture: user.picture };
  for (const [field, key] of SHEET_FIELDS) account[field] = localStorage.getItem(key) || undefined;
  saveAccount(account);
}

/**
 * Makes a saved account the open one. The page must be reloaded after this, so that nothing of the
 * previous person is left in memory. Without a session, a new token comes from the account's cookie.
 */
export function activateAccount(id: string, session?: Session): boolean {
  const account = readAccounts().find((a) => a.id === id);
  if (!account) return false;
  // The user goes first: from then on, other tabs no longer write here for the previous person.
  const user: GoogleUser = { id, name: account.name, email: account.email, picture: account.picture };
  localStorage.setItem(AUTH_STORAGE_KEYS.USER, JSON.stringify(user));
  const values: [string, string | undefined][] = [
    [AUTH_STORAGE_KEYS.TOKEN, session?.token],
    [AUTH_STORAGE_KEYS.EXPIRES_AT, session && String(session.expiresAt)],
    ...SHEET_FIELDS.map(([field, key]): [string, string | undefined] => [key, account[field]]),
  ];
  for (const [key, value] of values) {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  }
  localStorage.setItem(AUTH_STORAGE_KEYS.OFFLINE_MODE, 'false');
  return true;
}

export function forgetAccount(id: string): void {
  writeAccounts(readAccounts().filter((a) => a.id !== id));
}

export function forgetAllAccounts(): void {
  localStorage.removeItem(AUTH_STORAGE_KEYS.ACCOUNTS);
}
