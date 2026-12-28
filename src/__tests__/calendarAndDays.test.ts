import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  billEvent, eventIdOf, finishConnecting, forgetCalendar, readCalendar, removeCalendar, startConnecting, syncCalendar, updateCalendar,
} from '../services/calendarSync';
import { Account, RecurringTransaction, Transaction } from '../types';
import { billsByDay, monthDays, spendByDay, weekOf } from '../utils/dailySpend';

const bill = (o: Partial<RecurringTransaction> = {}): RecurringTransaction => ({
  id: 'rec-1', title: 'YouTube', amount: 299, type: 'expense', categoryId: 'c', accountId: 'sbi', paymentMethod: 'UPI',
  frequency: 'monthly', nextDueDate: '2027-01-01', startDate: '2026-01-01', active: true, updatedAt: '', rev: 1, isDeleted: false, ...o,
});
const accounts = [{ id: 'sbi', name: 'SBI' }] as Account[];

/** Google Calendar and the Sheet's Drive entry, in memory. Deleted event IDs stay taken, as they do at Google. */
const google = { calendars: new Map<string, Map<string, any>>(), shared: null as string | null, refuse: '' as string, calls: [] as string[] };
async function fakeFetch(input: string, init: RequestInit = {}) {
  const url = new URL(input);
  const method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : null;
  const reply = (status: number, data: unknown = {}) => new Response(status === 204 ? null : JSON.stringify(data), { status });
  google.calls.push(method);
  if (google.refuse === 'offline') throw new TypeError('Failed to fetch');
  if (url.pathname.startsWith('/drive/')) {
    if (method === 'PATCH') google.shared = body.appProperties.trackwiseCalendar;
    return reply(200, { appProperties: { trackwiseCalendar: google.shared ?? undefined } });
  }
  if (google.refuse) return reply(403, { error: { message: google.refuse } });
  const [, calendarId, , eventId] = /calendars\/?([^/]*)(\/events)?\/?(.*)$/.exec(url.pathname)!;
  if (!calendarId) {
    const id = `cal${google.calendars.size + 1}`;
    google.calendars.set(id, new Map());
    return reply(200, { id });
  }
  const events = google.calendars.get(calendarId);
  if (!events) return reply(404);
  if (method === 'GET') return reply(200, { items: [...events.values()].filter((e) => e.status !== 'cancelled') });
  if (method === 'DELETE') {
    if (eventId) events.get(eventId).status = 'cancelled';
    else google.calendars.delete(calendarId);
    return reply(204);
  }
  if (method === 'POST' && events.has(body.id)) return reply(409);
  events.set(body.id, body);
  return reply(200, body);
}
const titles = (id = 'cal1') => [...(google.calendars.get(id)?.values() ?? [])].filter((e) => e.status !== 'cancelled').map((e) => e.summary);
const sync = (...recurring: RecurringTransaction[]) => {
  google.calls = [];
  return syncCalendar('token', 'me', 'sheet', { recurring, accounts }, '₹');
};

describe('Google Calendar', () => {
  beforeEach(() => {
    Object.assign(google, { calendars: new Map(), shared: null, refuse: '', calls: [] });
    vi.stubGlobal('fetch', fakeFetch);
    vi.stubGlobal('window', new EventTarget());
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    startConnecting('me', 1);
    finishConnecting('me');
  });
  afterEach(() => {
    forgetCalendar();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('makes valid event IDs, and reminders at 9 am before the due date', () => {
    expect(eventIdOf('rec_1-é')).toMatch(/^[a-v0-9]{5,1024}$/);
    const event = billEvent(bill({ nextDueDate: '2027-01-31', paymentsLeft: 3 }), accounts, '₹', 3);
    expect(event).toMatchObject({ summary: 'YouTube due: ₹299', description: 'Paid from SBI', start: { date: '2027-01-31' }, end: { date: '2027-02-01' } });
    expect(event.recurrence).toEqual(['RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1;COUNT=3']);
    expect(event.reminders.overrides[0].minutes).toBe(2 * 24 * 60 + 15 * 60);
  });

  it('adds, changes and removes events, and asks nothing when no bill has changed', async () => {
    await sync(bill(), bill({ id: 'rec-2', title: 'Netflix', amount: 199 }), bill({ id: 'pay', type: 'income' }));
    expect(titles()).toEqual(['YouTube due: ₹299', 'Netflix due: ₹199']);
    await sync(bill(), bill({ id: 'rec-2', title: 'Netflix', amount: 199 }));
    expect(google.calls).toEqual([]);
    await sync(bill({ amount: 349 }));
    expect(titles()).toEqual(['YouTube due: ₹349']);
    await sync(bill({ amount: 349 }), bill({ id: 'rec-2', title: 'Netflix' })); // the deleted ID is used again
    expect(titles()).toHaveLength(2);
  });

  it('uses the same calendar on another device, and makes a new one if it was deleted', async () => {
    await sync(bill());
    forgetCalendar('me');
    startConnecting('me', 1);
    finishConnecting('me');
    await sync(bill());
    expect(google.calendars.size).toBe(1);
    google.calendars.clear();
    await sync(bill({ amount: 5 }));
    expect(titles()).toEqual(['YouTube due: ₹5']);
  });

  it('leaves alone what the user added to the calendar', async () => {
    await sync(bill());
    google.calendars.get('cal1')!.set('own', { id: 'own', summary: 'Mine' });
    await sync();
    expect(titles()).toEqual(['Mine']);
  });

  it('says what went wrong, and tries again when that can help', async () => {
    google.refuse = 'offline';
    await sync(bill());
    expect(readCalendar('me')?.error).toMatch(/could not be reached/);
    google.refuse = '';
    await sync(bill());
    expect(readCalendar('me')?.error).toBeUndefined();
    google.refuse = 'Request had insufficient authentication scopes.';
    await sync(bill({ amount: 1 }));
    expect(readCalendar('me')?.needsAccess).toBe(true);
    await sync(bill({ amount: 2 }));
    expect(google.calls).toEqual([]);
  });

  it('is turned on only for the account that asked, and removes only its own calendar', async () => {
    startConnecting('me', 3);
    finishConnecting('someone-else');
    expect(readCalendar('someone-else')).toBeNull();
    await sync(bill());
    google.calendars.set('private', new Map());
    await removeCalendar('token', 'me', 'sheet');
    expect([...google.calendars.keys()]).toEqual(['private']);
    expect(google.shared).toBeNull();
    updateCalendar('me', { sent: 'late' }); // from a sync that was still running
    expect(readCalendar('me')).toBeNull();
  });
});

describe('spending by day', () => {
  const tx = (o: Partial<Transaction>) => ({ type: 'expense', amount: 100, date: '2027-01-05', ...o }) as Transaction;

  it('adds up the user’s own spending', () => {
    const days = spendByDay([
      tx({}), tx({ amount: 50, owed: [{ id: 'o', person: 'Ravi', amount: 20 }] }), tx({ type: 'income' }), tx({ type: 'transfer' }), tx({ loan: 'Ravi' }), tx({ date: '2027-01-06', isDeleted: true }),
    ]);
    expect([...days]).toEqual([['2027-01-05', 130]]);
  });

  it('starts weeks on Monday', () => {
    expect(weekOf('2027-01-03')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    const january = monthDays('2027-01'); // the 1st is a Friday
    expect(january.slice(0, 5)).toEqual([null, null, null, null, '2027-01-01']);
    expect(january).toHaveLength(35);
  });

  it('finds the bills due in the period', () => {
    const bills = billsByDay([bill({ frequency: 'weekly' }), bill({ active: false }), bill({ type: 'income' })], '2027-01-02', '2027-01-15');
    expect([...bills.keys()]).toEqual(['2027-01-08', '2027-01-15']);
  });
});
