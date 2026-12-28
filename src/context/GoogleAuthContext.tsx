import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { GoogleUser, GoogleSyncInfo, SyncDataset, SyncResult } from '../types';
import {
  fetchGoogleUserInfo,
  NEARLY_FULL_PERCENT,
  findOrCreateTrackWiseSheet,
  syncWithSheet,
} from '../services/googleSheetsService';
import { SHEET_NOT_FOUND, TOKEN_EXPIRED } from '../services/sheets/googleApi';
import { SheetStructureError } from '../services/sheets/schema';
import {
  addPendingLogout,
  clearPendingLogout,
  endGoogleSession,
  readPendingLogouts,
} from '../services/disconnect';
import {
  activateAccount,
  activeAccountId,
  AUTH_STORAGE_KEYS,
  forgetAccount,
  forgetAllAccounts,
  readAccounts,
  rememberActiveAccount,
  saveAccount,
  SavedAccount,
} from '../services/savedAccounts';
import { readRefresh, TokenResult } from '../services/tokenRefresh';
import {
  CALENDAR_SCOPE,
  cancelConnecting,
  finishConnecting,
  forgetCalendar,
  readCalendar,
  removeCalendar,
  startConnecting,
  syncCalendar,
} from '../services/calendarSync';
import { ADOPT_GUEST_KEY } from '../utils/idbStorage';

const SYNC_LOCK_NAME = 'trackwise_sheets_sync';
const OAUTH_PKCE_STORAGE_KEY = 'trackwise_oauth_pkce';
/** How long switching accounts waits for a sync that is still running. */
const SWITCH_WAIT_MS = 5000;
/** When the "nearly full" warning was last closed. It comes back after a week. */
const SHEET_FULL_SEEN_KEY = 'trackwise_sheet_full_seen';
const SHEET_FULL_REPEAT_MS = 7 * 24 * 60 * 60 * 1000;

function nearlyFullWarning(percentFull: number): string[] {
  const seen = Number(localStorage.getItem(SHEET_FULL_SEEN_KEY)) || 0;
  if (percentFull < NEARLY_FULL_PERCENT || Date.now() - seen < SHEET_FULL_REPEAT_MS) return [];
  return [
    `Your Google Sheet is ${Math.floor(percentFull)}% full. When it is full, TrackWise can no longer back up to it. ` +
      'Download a backup, then make room by deleting tabs you added, or empty rows and columns.',
  ];
}

// In-memory sequential fallback mutex when Web Locks API is unavailable
let fallbackSyncLockChain: Promise<void> = Promise.resolve();

async function withSyncLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
    return navigator.locks.request(SYNC_LOCK_NAME, async () => {
      return task();
    });
  }

  const prev = fallbackSyncLockChain;
  let release: () => void = () => {};
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  fallbackSyncLockChain = prev.then(() => next);

  try {
    await prev;
    return await task();
  } finally {
    release();
  }
}

// Request strictly drive.file scope + openid email profile
const OAUTH_SCOPES = 'openid email profile https://www.googleapis.com/auth/drive.file';

interface StoredPKCE {
  state: string;
  verifier: string;
  expiresAt: number;
}

function base64UrlEncode(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function generatePKCE(): Promise<{ verifier: string; challenge: string } | null> {
  if (typeof window === 'undefined' || !window.crypto) {
    return null;
  }
  const array = new Uint8Array(32);
  window.crypto.getRandomValues(array);
  const verifier = base64UrlEncode(array.buffer);

  if (window.crypto.subtle && typeof window.crypto.subtle.digest === 'function') {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(verifier);
      const digest = await window.crypto.subtle.digest('SHA-256', data);
      const challenge = base64UrlEncode(digest);
      return { verifier, challenge };
    } catch {
      return null;
    }
  }
  return null;
}

interface InitialRedirectResult {
  code: string | null;
  state: string | null;
  error: string | null;
  codeVerifier: string | null;
}

/**
 * StrictMode-Safe Single-Use Code Consumption:
 * Consumes and scrubs ?code=...&state=... from the URL bar immediately at module load
 * so React 18 <StrictMode> double-mounting or page refreshes can NEVER replay the same code.
 */
function consumeRedirectUrlParams(): InitialRedirectResult {
  if (typeof window === 'undefined' || !window.location.search) {
    return { code: null, state: null, error: null, codeVerifier: null };
  }

  const searchParams = new URLSearchParams(window.location.search);
  const code = searchParams.get('code');
  const returnedState = searchParams.get('state');
  const error = searchParams.get('error');

  if (!code && !error) {
    return { code: null, state: null, error: null, codeVerifier: null };
  }

  // Always scrub ?code=...&state=... from the URL bar immediately
  try {
    window.history.replaceState(null, '', window.location.pathname);
  } catch {}

  if (error) {
    return {
      code: null,
      state: returnedState,
      error:
        error === 'access_denied'
          ? 'Google Sign-In was cancelled or access was denied.'
          : `Google Sign-In error: ${error}`,
      codeVerifier: null,
    };
  }

  if (!code) {
    return { code: null, state: null, error: null, codeVerifier: null };
  }

  // Validate CSRF state & retrieve PKCE code_verifier from localStorage (with 10-minute expiry)
  const rawPKCE = localStorage.getItem(OAUTH_PKCE_STORAGE_KEY);
  localStorage.removeItem(OAUTH_PKCE_STORAGE_KEY);

  let codeVerifier: string | null = null;
  if (rawPKCE) {
    try {
      const parsed: StoredPKCE = JSON.parse(rawPKCE);
      if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
        return {
          code: null,
          state: returnedState,
          error: 'Sign-in session expired (10-minute timeout). Please sign in again.',
          codeVerifier: null,
        };
      }
      if (parsed.state !== returnedState) {
        return {
          code: null,
          state: returnedState,
          error: 'OAuth security state mismatch (possible CSRF attack). Authentication blocked.',
          codeVerifier: null,
        };
      }
      codeVerifier = parsed.verifier;
    } catch {
      return {
        code: null,
        state: returnedState,
        error: 'Corrupt authentication session state. Please sign in again.',
        codeVerifier: null,
      };
    }
  } else {
    return {
      code: null,
      state: returnedState,
      error: 'Missing security session. Please initiate sign-in directly from TrackWise.',
      codeVerifier: null,
    };
  }

  return { code, state: returnedState, error: null, codeVerifier };
}

const initialRedirectResult = consumeRedirectUrlParams();
if (!initialRedirectResult.code) cancelConnecting(); // cancelled, or left Google's page
const redeemedCodeSet = new Set<string>();

interface GoogleAuthContextType {
  user: GoogleUser | null;
  accessToken: string | null;
  isTokenExpired: boolean;
  isOfflineMode: boolean;
  isAuthenticating: boolean;
  authError: string | null;
  clearAuthError: () => void;
  syncInfo: GoogleSyncInfo;
  effectiveClientId: string;
  isConfigured: boolean;
  loginWithGoogle: () => void;
  loginWithRedirect: () => void;
  /** Signs out the open account only. */
  logout: () => void;
  logoutAll: () => void;
  /** Everyone signed in on this device, the open account included. */
  accounts: SavedAccount[];
  isSwitching: boolean;
  switchAccount: (id: string) => void;
  addAccount: () => void;
  continueOffline: () => void;
  setCustomClientId: (id: string) => void;
  reconnectSync: () => void;
  /** Opens Google's page to ask for the calendar permission. */
  connectCalendar: (days: number) => void;
  /** Deletes the TrackWise calendar. Throws if that did not work. */
  turnOffCalendar: () => Promise<void>;
  performSync: (data: SyncDataset, currencySymbol: string) => Promise<SyncResult>;
  dismissSyncNotice: () => void;
}

const GoogleAuthContext = createContext<GoogleAuthContextType | undefined>(undefined);

export const GoogleAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const envClientId = String((import.meta as any).env?.VITE_GOOGLE_CLIENT_ID || '')
    .trim()
    .replace(/^["']|["']$/g, '');
  const [customClientId, setCustomClientIdState] = useState<string>(() => {
    return String(localStorage.getItem(AUTH_STORAGE_KEYS.CUSTOM_CLIENT_ID) || '')
      .trim()
      .replace(/^["']|["']$/g, '');
  });

  const effectiveClientId = envClientId || customClientId;
  const isConfigured = Boolean(effectiveClientId);

  const [user, setUser] = useState<GoogleUser | null>(() => {
    const raw = localStorage.getItem(AUTH_STORAGE_KEYS.USER);
    try {
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [accounts, setAccounts] = useState<SavedAccount[]>(() => {
    rememberActiveAccount(); // someone who signed in before there was a list
    return readAccounts();
  });
  const [isSwitching, setIsSwitching] = useState(false);

  const [accessToken, setAccessToken] = useState<string | null>(() => {
    return localStorage.getItem(AUTH_STORAGE_KEYS.TOKEN) || null;
  });

  const [tokenExpiresAt, setTokenExpiresAt] = useState<number | null>(() => {
    const raw = localStorage.getItem(AUTH_STORAGE_KEYS.EXPIRES_AT);
    return raw ? parseInt(raw, 10) : null;
  });

  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(() => {
    return localStorage.getItem(AUTH_STORAGE_KEYS.OFFLINE_MODE) === 'true';
  });

  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(() => {
    return Boolean(initialRedirectResult.code && !initialRedirectResult.error);
  });
  const [authError, setAuthError] = useState<string | null>(() => initialRedirectResult.error);

  const [syncInfo, setSyncInfo] = useState<GoogleSyncInfo>(() => {
    return {
      spreadsheetId: localStorage.getItem(AUTH_STORAGE_KEYS.SHEET_ID) || null,
      spreadsheetUrl: localStorage.getItem(AUTH_STORAGE_KEYS.SHEET_URL) || null,
      lastSyncedAt: localStorage.getItem(AUTH_STORAGE_KEYS.LAST_SYNC) || null,
      syncState: 'idle',
      pendingCount: 0,
    };
  });

  /** Google has ended this session, so only signing in again helps. An old token alone does not mean that. */
  const [isTokenExpired, setIsTokenExpired] = useState(false);
  const refreshInFlight = useRef<Promise<TokenResult> | null>(null);

  const storeToken = useCallback((token: string, expiresIn?: number) => {
    const expiresAt = Date.now() + (expiresIn || 3600) * 1000;
    setAccessToken(token);
    setTokenExpiresAt(expiresAt);
    setIsTokenExpired(false);
    localStorage.setItem(AUTH_STORAGE_KEYS.TOKEN, token);
    localStorage.setItem(AUTH_STORAGE_KEYS.EXPIRES_AT, expiresAt.toString());
  }, []);

  /** Gets a new token from the session cookie. Calls made at the same time share one request. */
  const refreshToken = useCallback((): Promise<TokenResult> => {
    const request = async (): Promise<TokenResult> => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ account: user?.id }),
        });
        // Another tab has switched accounts: this token must not be used for the new one.
        if (activeAccountId() !== (user?.id ?? null)) return { token: null, reason: 'other-account' };
        const outcome = readRefresh(res.status, await res.json().catch(() => null));
        if (outcome.token) storeToken(outcome.token, outcome.expiresIn);
        else if (outcome.reason === 'signed-out') setIsTokenExpired(user !== null);
        return outcome;
      } catch (e) {
        console.warn('[TrackWise Auth] Silent token refresh attempt failed:', e);
        return { token: null, reason: 'unreachable' };
      }
    };
    refreshInFlight.current ??= request().finally(() => {
      refreshInFlight.current = null;
    });
    return refreshInFlight.current;
  }, [user, storeToken]);

  // Always-fresh token accessor: refreshes silently whenever expiring within 60 seconds
  const getValidAccessToken = useCallback(async (): Promise<TokenResult> => {
    if (accessToken && tokenExpiresAt && Date.now() < tokenExpiresAt - 60000) return { token: accessToken };
    return refreshToken();
  }, [accessToken, tokenExpiresAt, refreshToken]);

  // Shared authorization code processing function with exact redirect_uri and PKCE verifier
  const processAuthCode = useCallback(
    async (code: string, redirectUri: string, codeVerifier: string | null) => {
      setIsAuthenticating(true);
      setAuthError(null);
      try {
        const exchangeRes = await fetch('/api/auth/exchange', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            code,
            redirect_uri: redirectUri,
            code_verifier: codeVerifier || undefined,
            replace_all: readPendingLogouts() === 'all' || undefined,
          }),
        });

        const rawText = await exchangeRes.text();
        let exchangeData: any;
        try {
          exchangeData = JSON.parse(rawText);
        } catch {
          throw new Error(
            `Authentication server error (${exchangeRes.status}). Check that GOOGLE_CLIENT_SECRET is configured in Vercel project settings.`
          );
        }

        if (!exchangeRes.ok || exchangeData.error) {
          throw new Error(exchangeData.error || 'Failed to exchange authorization code.');
        }

        const freshToken = exchangeData.access_token;
        const expiresIn = exchangeData.expires_in || 3600;
        const expiresAt = Date.now() + expiresIn * 1000;

        // Who is this? Nothing is saved before we know, as someone else may be signed in already.
        const profile = await fetchGoogleUserInfo(freshToken);
        // A new sign-in replaces this person's old session that could not be ended.
        clearPendingLogout(profile.id);
        finishConnecting(profile.id);

        const openId = activeAccountId();
        if (openId && openId !== profile.id) {
          rememberActiveAccount();
          saveAccount(profile);
          activateAccount(profile.id, { token: freshToken, expiresAt });
          window.location.replace('/');
          return;
        }

        storeToken(freshToken, expiresIn);
        setIsOfflineMode(false);
        localStorage.setItem(AUTH_STORAGE_KEYS.OFFLINE_MODE, 'false');

        setUser(profile);
        localStorage.setItem(AUTH_STORAGE_KEYS.USER, JSON.stringify(profile));
        rememberActiveAccount();
        setAccounts(readAccounts());
        setIsAuthenticating(false);

        // Discover or create Google Sheet
        setSyncInfo((prev) => ({ ...prev, syncState: 'syncing', errorMessage: undefined }));
        const sheet = await findOrCreateTrackWiseSheet(freshToken);
        if (activeAccountId() !== profile.id) return;
        setSyncInfo((prev) => ({
          ...prev,
          spreadsheetId: sheet.spreadsheetId,
          spreadsheetUrl: sheet.spreadsheetUrl,
          syncState: 'idle',
        }));
        localStorage.setItem(AUTH_STORAGE_KEYS.SHEET_ID, sheet.spreadsheetId);
        localStorage.setItem(AUTH_STORAGE_KEYS.SHEET_URL, sheet.spreadsheetUrl);
      } catch (err: any) {
        console.error('Auth code exchange error:', err);
        setIsAuthenticating(false);
        setAuthError(err.message || 'Failed to complete Google Sign-In exchange.');
      }
    },
    [storeToken]
  );

  // Single-use execution of initial redirect result (StrictMode-safe guard)
  useEffect(() => {
    if (initialRedirectResult.code && !redeemedCodeSet.has(initialRedirectResult.code)) {
      redeemedCodeSet.add(initialRedirectResult.code);
      const exactOrigin = window.location.origin; // Strictly window.location.origin without trailing slash
      processAuthCode(
        initialRedirectResult.code,
        exactOrigin,
        initialRedirectResult.codeVerifier
      );
    }
  }, [processAuthCode]);

  // Try silent session restoration on initial mount via HttpOnly refresh cookie
  useEffect(() => {
    let mounted = true;
    const trySilentRestore = async () => {
      if (initialRedirectResult.code) return; // signing in right now

      // Someone signed out while the server was unreachable: finish that, do not sign them back in.
      const pending = readPendingLogouts();
      if (pending === 'all') {
        if ((await endGoogleSession(null)).ended) clearPendingLogout();
        return;
      }
      for (const id of pending) {
        if ((await endGoogleSession(null, id)).ended) clearPendingLogout(id);
      }
      // Signed out, with other accounts still here: the user chooses which one to open.
      if (!user && (pending.length > 0 || readAccounts().length > 0)) return;

      if (accessToken && tokenExpiresAt && Date.now() < tokenExpiresAt - 60000) {
        return;
      }
      const { token } = await refreshToken();
      if (!token || user || !mounted) return;
      try {
        const profile = await fetchGoogleUserInfo(token);
        if (!mounted) return;
        setUser(profile);
        localStorage.setItem(AUTH_STORAGE_KEYS.USER, JSON.stringify(profile));
        rememberActiveAccount();
        setAccounts(readAccounts());
        setIsOfflineMode(false);
        localStorage.setItem(AUTH_STORAGE_KEYS.OFFLINE_MODE, 'false');
      } catch (e) {
        console.warn('[TrackWise Auth] Could not restore the session:', e);
      }
    };

    trySilentRestore();
    return () => {
      mounted = false;
    };
  }, []);

  // Another tab switched accounts or signed out. This one still holds the previous person's data.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== AUTH_STORAGE_KEYS.USER) return;
      if (activeAccountId() !== (user?.id ?? null)) window.location.replace('/');
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [user]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const setCustomClientId = useCallback((id: string) => {
    const cleaned = id.trim().replace(/^["']|["']$/g, '');
    setCustomClientIdState(cleaned);
    if (cleaned) {
      localStorage.setItem(AUTH_STORAGE_KEYS.CUSTOM_CLIENT_ID, cleaned);
    } else {
      localStorage.removeItem(AUTH_STORAGE_KEYS.CUSTOM_CLIENT_ID);
    }
  }, []);

  /**
   * Primary Sign-In Method: Direct Redirect Flow (response_type=code) with PKCE (S256) & CSRF state.
   * Stores PKCE verifier + state in localStorage with 10-minute expiry (mobile PWA safe).
   * Strictly matches window.location.origin (no trailing slash).
   */
  const startSignIn = useCallback(async (options: { email?: string; chooseAccount?: boolean; calendarDays?: number } = {}) => {
    setAuthError(null);
    if (!effectiveClientId) {
      setAuthError('Google Client ID is not configured. Please check VITE_GOOGLE_CLIENT_ID.');
      return;
    }

    const redirectUri = window.location.origin;
    const isSamePerson = user !== null && options.email === user.email;
    if (isSamePerson && options.calendarDays) startConnecting(user.id, options.calendarDays);
    else cancelConnecting();
    // Only for those who use it. Without it here, reconnecting would lose the permission.
    const wantsCalendar = isSamePerson && (options.calendarDays || readCalendar(user.id));

    // Someone who has been working offline expects that data to come with them.
    if (isOfflineMode) localStorage.setItem(ADOPT_GUEST_KEY, 'true');
    else localStorage.removeItem(ADOPT_GUEST_KEY);

    const state =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}_${Math.random().toString(36).slice(2)}`;

    let challenge = '';
    let verifier = '';
    try {
      const pkce = await generatePKCE();
      if (pkce) {
        verifier = pkce.verifier;
        challenge = pkce.challenge;
      }
    } catch (e) {
      console.warn('PKCE generation failed:', e);
    }

    // Save PKCE session to localStorage with 10-minute expiry
    const pkceSession: StoredPKCE = {
      state,
      verifier,
      expiresAt: Date.now() + 10 * 60 * 1000,
    };
    localStorage.setItem(OAUTH_PKCE_STORAGE_KEY, JSON.stringify(pkceSession));

    const params = new URLSearchParams({
      client_id: effectiveClientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: wantsCalendar ? `${OAUTH_SCOPES} ${CALENDAR_SCOPE}` : OAUTH_SCOPES,
      access_type: 'offline',
      prompt: options.chooseAccount ? 'select_account consent' : 'consent',
      state,
    });
    if (options.email) params.set('login_hint', options.email);

    if (challenge) {
      params.set('code_challenge', challenge);
      params.set('code_challenge_method', 'S256');
    }

    window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  }, [effectiveClientId, isOfflineMode, user]);

  const loginWithRedirect = useCallback(() => {
    startSignIn();
  }, [startSignIn]);

  // Primary entrypoint is now Direct Redirect
  const loginWithGoogle = useCallback(() => {
    loginWithRedirect();
  }, [loginWithRedirect]);

  const reconnectSync = useCallback(() => {
    startSignIn({ email: user?.email });
  }, [startSignIn, user]);

  const connectCalendar = useCallback((days: number) => {
    startSignIn({ email: user?.email, calendarDays: days });
  }, [startSignIn, user]);

  /** Google asks which account to use, so a second one can be added. */
  const addAccount = useCallback(() => {
    startSignIn({ chooseAccount: true });
  }, [startSignIn]);

  /** Opens another saved account. The page reloads, so nothing of the previous one is left in memory. */
  const switchAccount = useCallback(
    async (id: string) => {
      if (id === user?.id || !readAccounts().some((a) => a.id === id)) return;
      setIsSwitching(true);
      await Promise.race([
        withSyncLock(async () => undefined),
        new Promise((resolve) => setTimeout(resolve, SWITCH_WAIT_MS)),
      ]);
      rememberActiveAccount();
      localStorage.removeItem(ADOPT_GUEST_KEY); // left behind by a sign-in that was cancelled
      if (activateAccount(id)) window.location.replace('/');
      else setIsSwitching(false);
    },
    [user]
  );

  const signOut = useCallback(async (everyone: boolean) => {
    const account = everyone ? undefined : user?.id;
    const { ended } = await endGoogleSession(accessToken, account);
    if (!ended) addPendingLogout(account);
    if (account) forgetAccount(account);
    else forgetAllAccounts();
    forgetCalendar(account); // signing out gives back every permission
    setAccounts(readAccounts());

    setUser(null);
    setAccessToken(null);
    setTokenExpiresAt(null);
    setIsTokenExpired(false);
    setIsOfflineMode(false);
    setAuthError(null);
    localStorage.removeItem(AUTH_STORAGE_KEYS.USER);
    localStorage.removeItem(AUTH_STORAGE_KEYS.TOKEN);
    localStorage.removeItem(AUTH_STORAGE_KEYS.EXPIRES_AT);
    localStorage.removeItem(AUTH_STORAGE_KEYS.OFFLINE_MODE);
    localStorage.removeItem(AUTH_STORAGE_KEYS.SHEET_ID);
    localStorage.removeItem(AUTH_STORAGE_KEYS.SHEET_URL);
    localStorage.removeItem(AUTH_STORAGE_KEYS.LAST_SYNC);
    localStorage.removeItem(OAUTH_PKCE_STORAGE_KEY);
    // Otherwise the next person to sign in here would sync into this user's Sheet.
    setSyncInfo({ spreadsheetId: null, spreadsheetUrl: null, lastSyncedAt: null, syncState: 'idle', pendingCount: 0 });
  }, [accessToken, user]);

  const logout = useCallback(() => {
    signOut(false);
  }, [signOut]);

  const logoutAll = useCallback(() => {
    signOut(true);
  }, [signOut]);

  const turnOffCalendar = useCallback(async () => {
    const sheetId = localStorage.getItem(AUTH_STORAGE_KEYS.SHEET_ID);
    const { token } = await getValidAccessToken();
    if (!user || !token || !sheetId) throw new Error('Google could not be reached.');
    await withSyncLock(() => removeCalendar(token, user.id, sheetId));
  }, [user, getValidAccessToken]);

  const dismissSyncNotice = useCallback(() => {
    if ((syncInfo.sheetPercentFull ?? 0) >= NEARLY_FULL_PERCENT) {
      localStorage.setItem(SHEET_FULL_SEEN_KEY, String(Date.now()));
    }
    setSyncInfo((prev) => ({ ...prev, errorMessage: undefined, warnings: undefined }));
  }, [syncInfo.sheetPercentFull]);

  const continueOffline = useCallback(() => {
    setIsOfflineMode(true);
    setAuthError(null);
    localStorage.setItem(AUTH_STORAGE_KEYS.OFFLINE_MODE, 'true');
  }, []);

  /**
   * Execute mutex-protected Live-Index Incremental Sync cycle
   */
  const performSync = useCallback(
    async (data: SyncDataset, currencySymbol: string): Promise<SyncResult> => {
      if (!user || isAuthenticating || !navigator.onLine) {
        return { success: false };
      }
      // Signed out, or switched in another tab, while this was running
      const isStillOpen = () => activeAccountId() === user.id;

      // Auto-refresh token if needed before syncing
      const { token: activeToken, reason } = await getValidAccessToken();
      if (!isStillOpen()) return { success: false };
      if (!activeToken) {
        const canRetry = reason === 'unreachable';
        setSyncInfo((prev) => ({
          ...prev,
          syncState: canRetry ? 'error' : 'token_expired',
          errorMessage: canRetry
            ? 'Google could not be reached just now. Your changes are saved on this device, and TrackWise will try again in a minute.'
            : undefined,
          warnings: undefined,
        }));
        return { success: false, canRetry };
      }

      const openSheet = async (): Promise<string> => {
        const sheet = await findOrCreateTrackWiseSheet(activeToken);
        if (!isStillOpen()) throw new Error('This account is no longer open.');
        setSyncInfo((prev) => ({
          ...prev,
          spreadsheetId: sheet.spreadsheetId,
          spreadsheetUrl: sheet.spreadsheetUrl,
        }));
        localStorage.setItem(AUTH_STORAGE_KEYS.SHEET_ID, sheet.spreadsheetId);
        localStorage.setItem(AUTH_STORAGE_KEYS.SHEET_URL, sheet.spreadsheetUrl);
        return sheet.spreadsheetId;
      };

      return withSyncLock(async (): Promise<SyncResult> => {
        if (!navigator.onLine || !isStillOpen()) {
          return { success: false };
        }

        setSyncInfo((prev) => ({ ...prev, syncState: 'syncing' }));

        try {
          const knownId = syncInfo.spreadsheetId || localStorage.getItem(AUTH_STORAGE_KEYS.SHEET_ID);
          let result;
          try {
            result = await syncWithSheet(activeToken, knownId || (await openSheet()), data, currencySymbol);
          } catch (err) {
            // The Sheet was deleted for good: find or create another and fill it from this device.
            if (!(err instanceof Error && err.message === SHEET_NOT_FOUND)) throw err;
            result = await syncWithSheet(activeToken, await openSheet(), data, currencySymbol);
          }

          if (!isStillOpen()) return { success: false };
          const nowIso = new Date().toISOString();
          const { merged, changed, percentFull } = result;
          const warnings = [...result.warnings, ...nearlyFullWarning(percentFull)];
          setSyncInfo((prev) => ({
            ...prev,
            syncState: 'synced',
            lastSyncedAt: nowIso,
            pendingCount: 0,
            errorMessage: undefined,
            warnings: warnings.length > 0 ? warnings : undefined,
            sheetPercentFull: percentFull,
          }));
          localStorage.setItem(AUTH_STORAGE_KEYS.LAST_SYNC, nowIso);

          const sheetId = localStorage.getItem(AUTH_STORAGE_KEYS.SHEET_ID);
          // Runs after this sync, which does not wait for it
          if (sheetId) void withSyncLock(() => syncCalendar(activeToken, user.id, sheetId, merged, currencySymbol));

          return { success: true, namespace: user.email, merged, changed };
        } catch (err: any) {
          if (!isStillOpen()) return { success: false };
          console.error('TrackWise Sheets Sync Error:', err);
          const isExp = err?.message === TOKEN_EXPIRED;
          if (isExp) setTokenExpiresAt(null); // Google refused it early: the next sync gets a new one
          const message =
            err instanceof SheetStructureError
              ? `Sync is paused and nothing was changed. ${err.message}`
              : err?.message || 'Sync failed.';
          setSyncInfo((prev) => ({
            ...prev,
            syncState: isExp ? 'token_expired' : 'error',
            errorMessage: isExp ? undefined : message,
            warnings: undefined,
          }));
          return { success: false };
        }
      });
    },
    [user, isAuthenticating, syncInfo.spreadsheetId, getValidAccessToken]
  );

  return (
    <GoogleAuthContext.Provider
      value={{
        user,
        accessToken,
        isTokenExpired,
        isOfflineMode,
        isAuthenticating,
        authError,
        clearAuthError,
        syncInfo,
        effectiveClientId,
        isConfigured,
        loginWithGoogle,
        loginWithRedirect,
        logout,
        logoutAll,
        accounts,
        isSwitching,
        switchAccount,
        addAccount,
        continueOffline,
        setCustomClientId,
        reconnectSync,
        connectCalendar,
        turnOffCalendar,
        performSync,
        dismissSyncNotice,
      }}
    >
      {children}
    </GoogleAuthContext.Provider>
  );
};

export const useGoogleAuth = () => {
  const context = useContext(GoogleAuthContext);
  if (!context) {
    throw new Error('useGoogleAuth must be used within a GoogleAuthProvider');
  }
  return context;
};
