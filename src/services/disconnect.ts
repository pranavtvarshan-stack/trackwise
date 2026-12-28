import { disableWrites, eraseDatabase, wipeDatabase } from '../utils/idbStorage';

/**
 * Set when the server could not be reached to end a session, so the next visit must not restore it.
 * Holds the IDs of those accounts, or 'true' for everyone.
 */
export const LOGOUT_PENDING_KEY = 'trackwise_logout_pending';
const EVERYONE = 'true';

export function readPendingLogouts(): 'all' | string[] {
  const value = localStorage.getItem(LOGOUT_PENDING_KEY);
  if (value === EVERYONE) return 'all';
  return value ? value.split(',') : [];
}

/** Without an account: everyone. */
export function addPendingLogout(account?: string): void {
  const pending = readPendingLogouts();
  if (pending === 'all') return;
  localStorage.setItem(LOGOUT_PENDING_KEY, account ? [...new Set([...pending, account])].join(',') : EVERYONE);
}

/** Without an account: everyone. */
export function clearPendingLogout(account?: string): void {
  const pending = readPendingLogouts();
  const left = account && pending !== 'all' ? pending.filter((id) => id !== account) : [];
  if (left.length > 0) localStorage.setItem(LOGOUT_PENDING_KEY, left.join(','));
  else localStorage.removeItem(LOGOUT_PENDING_KEY);
}

/** Tells the login screen, after the reload, how disconnecting went. */
const RESULT_KEY = 'trackwise_disconnect_result';
export type DisconnectResult = 'done' | 'not_revoked';

type TabMessage = 'stop' | 'reload';
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('trackwise_disconnect');

/** Other open tabs still hold the data in memory and would save it back, so they must stop too. */
export function listenForDisconnect(): void {
  channel?.addEventListener('message', (event: MessageEvent<TabMessage>) => {
    disableWrites();
    if (event.data === 'reload') window.location.replace('/');
  });
}

/**
 * Ends one account's server session, or everyone's, and revokes Google access.
 * The access token is a fallback for a missing cookie.
 */
export async function endGoogleSession(
  accessToken: string | null,
  account?: string
): Promise<{ ended: boolean; revoked: boolean }> {
  try {
    const res = await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ account }),
    });
    if (!res.ok) return { ended: false, revoked: false };
    const body: { success?: boolean; revoked?: boolean } = await res.json();
    return { ended: body.success === true, revoked: body.revoked === true };
  } catch {
    return { ended: false, revoked: false };
  }
}

function clearLocalKeys(): void {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('trackwise_')) localStorage.removeItem(key);
  }
}

/**
 * Revokes Google access, erases every TrackWise record and setting in this browser, and
 * reloads. Files in the user's Google Drive are not touched. Throws if the data could not be erased.
 */
export async function disconnectAndClearLocalData(isSignedIn: boolean, accessToken: string | null): Promise<void> {
  const { ended, revoked } = await endGoogleSession(accessToken);
  channel?.postMessage('stop' satisfies TabMessage);
  try {
    await wipeDatabase();
  } catch (err) {
    channel?.postMessage('reload' satisfies TabMessage); // so the other tabs can save again
    throw err;
  }
  clearLocalKeys();
  if (!ended) addPendingLogout();
  const result: DisconnectResult = isSignedIn && !revoked ? 'not_revoked' : 'done';
  sessionStorage.setItem(RESULT_KEY, result);
  channel?.postMessage('reload' satisfies TabMessage);
  window.location.replace('/');
}

/** Removes the saved copy of the app. Skipped when the server is unreachable, or the app could not load again. */
async function clearAppCaches(): Promise<void> {
  if (!('caches' in window) || !('serviceWorker' in navigator)) return;
  try {
    const res = await fetch('/', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!res.ok) return;
  } catch {
    return;
  }
  for (const key of await caches.keys()) await caches.delete(key);
  for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister();
}

/** For the crash screen: erases all local data and the saved copy of the app, then reloads. */
export async function clearDataAfterCrash(): Promise<void> {
  channel?.postMessage('stop' satisfies TabMessage);
  try {
    await eraseDatabase();
  } catch (err) {
    channel?.postMessage('reload' satisfies TabMessage); // so the other tabs can save again
    throw err;
  }
  // An unfinished sign-out must still be completed on the next visit
  const isLogoutPending = localStorage.getItem(LOGOUT_PENDING_KEY);
  localStorage.clear();
  if (isLogoutPending) localStorage.setItem(LOGOUT_PENDING_KEY, isLogoutPending);
  await clearAppCaches().catch((err) => console.warn('[TrackWise] Could not clear the app cache:', err));
  channel?.postMessage('reload' satisfies TabMessage);
  window.location.replace('/');
}

export function readDisconnectResult(): DisconnectResult | null {
  const value = sessionStorage.getItem(RESULT_KEY);
  return value === 'done' || value === 'not_revoked' ? value : null;
}

export function clearDisconnectResult(): void {
  sessionStorage.removeItem(RESULT_KEY);
}
