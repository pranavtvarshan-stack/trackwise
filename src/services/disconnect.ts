import { disableWrites, wipeDatabase } from '../utils/idbStorage';

/** Set when the server could not be reached to end the session, so the next visit must not restore it. */
export const LOGOUT_PENDING_KEY = 'trackwise_logout_pending';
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

/** Ends the server session and revokes Google access. The access token is a fallback for a missing cookie. */
export async function endGoogleSession(accessToken: string | null): Promise<{ ended: boolean; revoked: boolean }> {
  try {
    const res = await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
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
  if (!ended) localStorage.setItem(LOGOUT_PENDING_KEY, 'true');
  const result: DisconnectResult = isSignedIn && !revoked ? 'not_revoked' : 'done';
  sessionStorage.setItem(RESULT_KEY, result);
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
