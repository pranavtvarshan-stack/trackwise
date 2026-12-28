import { addDays, format, parseISO } from 'date-fns';
import { Account, RecurringTransaction } from '../types';
import { calendarBills, recurrenceRule } from '../utils/ics';
import { TOKEN_EXPIRED } from './sheets/googleApi';

/** Lets TrackWise make its own calendar and manage only that one. It cannot see the user's other calendars. */
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
export const CALENDAR_NAME = 'TrackWise Bills';
export const REMIND_DAYS = [1, 3, 7];

const CALENDARS = 'https://www.googleapis.com/calendar/v3/calendars';
const DRIVE_FILES = 'https://www.googleapis.com/drive/v3/files';
const KEY = 'trackwise_calendar_';
/** The account and choice waiting for Google's permission page. */
const PENDING_KEY = 'trackwise_calendar_pending';
const CHANGE_EVENT = 'trackwise:calendar-change';

/** Kept per account on this device. */
export interface CalendarSettings {
  /** How many days before a bill the reminder comes, at 9 am. */
  days: number;
  calendarId?: string;
  /** What was last sent, so that Google is only asked when a bill has changed. */
  sent?: string;
  error?: string;
  /** The permission is missing, so the user has to connect again. */
  needsAccess?: boolean;
}

const announce = () => window.dispatchEvent(new Event(CHANGE_EVENT));

export function onCalendarChange(callback: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}
export const calendarSnapshot = (userId: string): string | null => localStorage.getItem(KEY + userId);

export function readCalendar(userId: string): CalendarSettings | null {
  try {
    const saved = JSON.parse(calendarSnapshot(userId) || 'null');
    return saved && REMIND_DAYS.includes(saved.days) ? saved : null;
  } catch {
    return null;
  }
}

/** Does nothing once the calendar was turned off, so a sync that is still running cannot turn it on again. */
export function updateCalendar(userId: string, changes: Partial<CalendarSettings>): void {
  const settings = readCalendar(userId);
  if (!settings) return;
  localStorage.setItem(KEY + userId, JSON.stringify({ ...settings, ...changes }));
  announce();
}

/** Without an account: everyone's. */
export function forgetCalendar(userId?: string): void {
  if (userId) localStorage.removeItem(KEY + userId);
  else Object.keys(localStorage).filter((key) => key.startsWith(KEY)).forEach((key) => localStorage.removeItem(key));
  announce();
}

// ── Asking for the permission ────────────────────────────────────────────────

export const startConnecting = (userId: string, days: number): void =>
  localStorage.setItem(PENDING_KEY, JSON.stringify({ userId, days }));
export const cancelConnecting = (): void => localStorage.removeItem(PENDING_KEY);
export const isConnecting = (): boolean => localStorage.getItem(PENDING_KEY) !== null;

/** Called once Google has let this account in again. */
export function finishConnecting(userId: string): void {
  const pending = localStorage.getItem(PENDING_KEY);
  cancelConnecting();
  if (!pending) return;
  const { userId: asked, days } = JSON.parse(pending);
  if (asked !== userId) return;
  localStorage.setItem(KEY + userId, JSON.stringify({ days } satisfies CalendarSettings));
  announce();
}

// ── Events ───────────────────────────────────────────────────────────────────

/** Google allows only the letters a to v and digits. The same bill gets the same ID on every device. */
export const eventIdOf = (billId: string): string =>
  `bill${[...new TextEncoder().encode(billId)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}-${h.toString(36)}`;
}

export function billEvent(bill: RecurringTransaction, accounts: Account[], symbol: string, days: number) {
  const nameOf = (id?: string) => accounts.find((a) => a.id === id)?.name ?? 'another account';
  const event = {
    id: eventIdOf(bill.id),
    status: 'confirmed', // also brings back an event that was deleted
    summary: `${bill.title} due: ${symbol}${bill.amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
    description:
      bill.type === 'transfer'
        ? `Transfer from ${nameOf(bill.accountId)} to ${nameOf(bill.transferToAccountId)}`
        : `Paid from ${nameOf(bill.accountId)}`,
    start: { date: bill.nextDueDate },
    end: { date: format(addDays(parseISO(bill.nextDueDate), 1), 'yyyy-MM-dd') },
    recurrence: [`RRULE:${recurrenceRule(bill)}`],
    transparency: 'transparent',
    // Counted back from midnight at the start of the due date
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: days * 24 * 60 - 9 * 60 }] },
  };
  return { ...event, extendedProperties: { private: { trackwise: hash(JSON.stringify(event)) } } };
}

// ── Google ───────────────────────────────────────────────────────────────────

class NoAccessError extends Error {}

async function call(token: string, url: string, init: { method?: string; body?: unknown } = {}, allowed: number[] = []): Promise<Response> {
  const res = await fetch(url, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  if (res.ok || allowed.includes(res.status)) return res;
  if (res.status === 401) throw new Error(TOKEN_EXPIRED);
  const details = await res.text().catch(() => '');
  console.error('[TrackWise Calendar] Request failed:', res.status, details);
  if (res.status === 403 && /accessNotConfigured|SERVICE_DISABLED/.test(details)) {
    throw new Error('The Google Calendar API is turned off for this app. The owner has to enable it in Google Cloud.');
  }
  if (res.status === 403 && /insufficientPermissions|insufficient authentication scopes/i.test(details)) {
    throw new NoAccessError('Google did not give TrackWise the calendar permission. Connect again and keep its box ticked.');
  }
  throw new Error('Google Calendar could not be updated. TrackWise will try again at the next sync.');
}

const eventsOf = (calendarId: string) => `${CALENDARS}/${encodeURIComponent(calendarId)}/events`;

/** The IDs and versions of the events TrackWise made. Null if the calendar is gone. */
async function listEvents(token: string, calendarId: string): Promise<Map<string, string> | null> {
  const found = new Map<string, string>();
  let page = '';
  do {
    const params = new URLSearchParams({ maxResults: '2500', ...(page && { pageToken: page }) });
    const res = await call(token, `${eventsOf(calendarId)}?${params}`, {}, [404, 410]);
    if (!res.ok) return null;
    const { items = [], nextPageToken = '' } = await res.json();
    for (const { id, status, extendedProperties } of items) {
      const version = extendedProperties?.private?.trackwise;
      if (version && status !== 'cancelled') found.set(id, version);
    }
    page = nextPageToken;
  } while (page);
  return found;
}

/** The calendar's ID is noted on the Sheet, so another device uses the same calendar. */
async function readSharedId(token: string, sheetId: string): Promise<string | undefined> {
  const res = await call(token, `${DRIVE_FILES}/${sheetId}?fields=appProperties`);
  return (await res.json()).appProperties?.trackwiseCalendar;
}
const saveSharedId = (token: string, sheetId: string, calendarId: string | null) =>
  call(token, `${DRIVE_FILES}/${sheetId}?fields=id`, { method: 'PATCH', body: { appProperties: { trackwiseCalendar: calendarId } } });

async function openCalendar(token: string, sheetId: string, knownId?: string): Promise<{ id: string; events: Map<string, string> }> {
  for (const id of new Set([knownId, await readSharedId(token, sheetId)])) {
    const events = id && (await listEvents(token, id));
    if (id && events) return { id, events };
  }
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const { id } = await (await call(token, CALENDARS, { method: 'POST', body: { summary: CALENDAR_NAME, timeZone } })).json();
  await saveSharedId(token, sheetId, id);
  return { id, events: new Map() };
}

interface Bills {
  recurring: RecurringTransaction[];
  accounts: Account[];
}

/** Makes the calendar match the bills. Problems are saved for the Bills page and never stop the Sheet from syncing. */
export async function syncCalendar(token: string, userId: string, sheetId: string, { recurring, accounts }: Bills, symbol: string): Promise<void> {
  const settings = readCalendar(userId);
  if (!settings || settings.needsAccess) return;
  const events = calendarBills(recurring).map((bill) => billEvent(bill, accounts, symbol, settings.days));
  const sent = hash(JSON.stringify(events));
  if (settings.sent === sent) return;

  try {
    const { id: calendarId, events: existing } = await openCalendar(token, sheetId, settings.calendarId);
    updateCalendar(userId, { calendarId });
    const url = eventsOf(calendarId);
    for (const event of events) {
      const version = existing.get(event.id);
      existing.delete(event.id);
      if (version === event.extendedProperties.private.trackwise) continue;
      // 409: the ID was used before, for example by an event that was deleted
      const wasAdded = version === undefined && (await call(token, url, { method: 'POST', body: event }, [409])).ok;
      if (!wasAdded) await call(token, `${url}/${event.id}`, { method: 'PUT', body: event });
    }
    for (const id of existing.keys()) await call(token, `${url}/${id}`, { method: 'DELETE' }, [404, 410]);
    updateCalendar(userId, { sent, error: undefined });
  } catch (err) {
    if (err instanceof Error && err.message === TOKEN_EXPIRED) return; // the next sync gets a new token
    const message = err instanceof TypeError ? 'Google Calendar could not be reached. TrackWise will try again at the next sync.' : (err as Error).message;
    updateCalendar(userId, { sent: undefined, error: message, needsAccess: err instanceof NoAccessError || undefined });
  }
}

/** Deletes the TrackWise calendar, and nothing else, and stops updating it. */
export async function removeCalendar(token: string, userId: string, sheetId: string): Promise<void> {
  const settings = readCalendar(userId);
  if (settings && !settings.needsAccess) {
    const id = settings.calendarId ?? (await readSharedId(token, sheetId));
    if (id) {
      await call(token, `${CALENDARS}/${encodeURIComponent(id)}`, { method: 'DELETE' }, [404, 410]);
      await saveSharedId(token, sheetId, null);
    }
  }
  forgetCalendar(userId);
}
