/**
 * App lock: asks for a PIN or fingerprint before showing anything. It is set per device and is not synced.
 * It keeps other people out of the app, but the data itself is not encrypted.
 */
const LOCK_KEY = 'trackwise_app_lock';
const TRIES_KEY = 'trackwise_app_lock_tries';
/** When this tab was last left while unlocked. Gone once the app is closed. */
const SEEN_KEY = 'trackwise_app_lock_seen';
const LOCK_EVENT = 'trackwise:lock';

const ITERATIONS = 310_000;
/** Switching accounts reloads the page, which should not ask for the PIN again. */
const RELOAD_GRACE_MS = 10_000;
const FREE_TRIES = 5;
const MAX_WAIT_MS = 15 * 60_000;

export const PIN_PATTERN = /^\d{4,8}$/;
export const LOCK_AFTER_MINUTES = [0, 1, 5, 15, 60];

export interface AppLock {
  salt: string;
  hash: string;
  iterations: number;
  /** Locks after being away this long. 0 means straight away. */
  minutes: number;
  /** The fingerprint or face credential, if it is turned on. */
  credentialId?: string;
}

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const randomBytes = (size: number) => crypto.getRandomValues(new Uint8Array(size));

async function hashPin(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return toBase64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)));
}

/** Browsers only offer this on https and localhost. */
export const canUseAppLock = (): boolean => typeof crypto !== 'undefined' && Boolean(crypto.subtle);

export function readLock(): AppLock | null {
  try {
    const lock = JSON.parse(localStorage.getItem(LOCK_KEY) || 'null');
    return lock?.salt && lock.hash && lock.iterations ? lock : null;
  } catch {
    return null;
  }
}

const CHANGE_EVENT = 'trackwise:lock-change';
const announceChange = () => typeof window !== 'undefined' && window.dispatchEvent(new Event(CHANGE_EVENT));

function writeLock(lock: AppLock): void {
  localStorage.setItem(LOCK_KEY, JSON.stringify(lock));
  announceChange();
}

/** Calls back when the lock or its choices change, in this tab or another. */
export function onLockChange(callback: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}
export const lockSnapshot = (): string | null => localStorage.getItem(LOCK_KEY);

/** Turns the lock on, or changes the PIN and keeps the other choices. */
export async function setPin(pin: string): Promise<void> {
  if (!PIN_PATTERN.test(pin)) throw new Error('The PIN must have 4 to 8 digits.');
  const salt = randomBytes(16);
  const hash = await hashPin(pin, salt, ITERATIONS);
  const old = readLock();
  writeLock({ minutes: old?.minutes ?? 1, credentialId: old?.credentialId, salt: toBase64(salt), hash, iterations: ITERATIONS });
  localStorage.removeItem(TRIES_KEY);
}

export function removeLock(): void {
  localStorage.removeItem(LOCK_KEY);
  localStorage.removeItem(TRIES_KEY);
  sessionStorage.removeItem(SEEN_KEY);
  announceChange();
}

export function updateLock(changes: Pick<Partial<AppLock>, 'minutes' | 'credentialId'>): void {
  const lock = readLock();
  if (lock) writeLock({ ...lock, ...changes });
}

// ── Wrong PINs ───────────────────────────────────────────────────────────────

function readTries(): { count: number; until: number } {
  try {
    const tries = JSON.parse(localStorage.getItem(TRIES_KEY) || 'null');
    return { count: Number(tries?.count) || 0, until: Number(tries?.until) || 0 };
  } catch {
    return { count: 0, until: 0 };
  }
}

/** How long until another PIN may be tried. */
export const waitMs = (now = Date.now()): number => Math.min(MAX_WAIT_MS, Math.max(0, readTries().until - now));

/** After 5 wrong PINs each further one means a longer wait: 30 seconds, then 1 minute, up to 15. */
export async function checkPin(pin: string, now = Date.now()): Promise<boolean> {
  const lock = readLock();
  if (!lock) return true;
  if (waitMs(now) > 0) return false;
  if ((await hashPin(pin, fromBase64(lock.salt), lock.iterations)) === lock.hash) {
    localStorage.removeItem(TRIES_KEY);
    return true;
  }
  const count = readTries().count + 1;
  const until = count < FREE_TRIES ? 0 : now + Math.min(MAX_WAIT_MS, 30_000 * 2 ** (count - FREE_TRIES));
  localStorage.setItem(TRIES_KEY, JSON.stringify({ count, until }));
  return false;
}

// ── Fingerprint or face ──────────────────────────────────────────────────────

export async function hasBiometrics(): Promise<boolean> {
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/** Asks the device for a fingerprint, face or its own screen lock, and links it to this browser only. */
export async function addBiometrics(): Promise<void> {
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(32),
      rp: { name: 'TrackWise' },
      user: { id: randomBytes(16), name: 'TrackWise app lock', displayName: 'TrackWise app lock' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error('Nothing was set up.');
  updateLock({ credentialId: toBase64(new Uint8Array(credential.rawId)) });
}

/** False if it was cancelled or did not match. There is no server to check the answer: the device decides. */
export async function checkBiometrics(signal?: AbortSignal): Promise<boolean> {
  const id = readLock()?.credentialId;
  if (!id) return false;
  try {
    const answer = await navigator.credentials.get({
      signal,
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: [{ type: 'public-key', id: fromBase64(id), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    if (!answer) return false;
    localStorage.removeItem(TRIES_KEY);
    return true;
  } catch {
    return false;
  }
}

// ── When to lock ─────────────────────────────────────────────────────────────

export const markLeft = (now = Date.now()): void => sessionStorage.setItem(SEEN_KEY, String(now));
export const clearLeft = (): void => sessionStorage.removeItem(SEEN_KEY);

/** Whether the time away was too long. Not knowing how long, or a clock that was set back, also counts. */
export function isAwayTooLong(minutes: number, now = Date.now(), graceMs = 0): boolean {
  const left = Number(sessionStorage.getItem(SEEN_KEY));
  const away = now - left;
  return !left || away < 0 || away >= Math.max(minutes * 60_000, graceMs);
}

export function shouldLockOnOpen(now = Date.now()): boolean {
  const lock = readLock();
  return lock !== null && isAwayTooLong(lock.minutes, now, RELOAD_GRACE_MS);
}

export const lockNow = (): boolean => window.dispatchEvent(new Event(LOCK_EVENT));
export function onLockNow(callback: () => void): () => void {
  window.addEventListener(LOCK_EVENT, callback);
  return () => window.removeEventListener(LOCK_EVENT, callback);
}
export const isLockKey = (key: string | null): boolean => key === LOCK_KEY;
