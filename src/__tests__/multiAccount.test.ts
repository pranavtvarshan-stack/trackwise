import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import exchange from '../../api/auth/exchange';
import logout from '../../api/auth/logout';
import refresh from '../../api/auth/refresh';
import {
  addPendingLogout,
  clearPendingLogout,
  readPendingLogouts,
} from '../services/disconnect';
import {
  activateAccount,
  activeAccountId,
  AUTH_STORAGE_KEYS as KEYS,
  forgetAccount,
  readAccounts,
  rememberActiveAccount,
  saveAccount,
} from '../services/savedAccounts';

const OLD = 'trackwise_refresh_token';
const idToken = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.x`;

/** Google, as the sign-in functions see it. Each refresh token belongs to one person. */
const google = {
  owners: {} as Record<string, string>,
  revoked: [] as string[],
  withIdToken: true,
  isDown: false,
};

function fakeFetch(url: string, init: RequestInit = {}) {
  if (google.isDown) return Promise.reject(new Error('Network error'));
  const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));
  const params = new URLSearchParams(String(init.body ?? ''));
  if (url.endsWith('/userinfo')) {
    const token = new Headers(init.headers).get('Authorization')!.replace('Bearer access-', '');
    return reply(200, { sub: token });
  }
  if (url.endsWith('/revoke')) {
    google.revoked.push(params.get('token')!);
    return reply(200, {});
  }
  const isCode = params.get('grant_type') === 'authorization_code';
  const sub = isCode ? params.get('code')! : google.owners[params.get('refresh_token')!];
  if (!sub) return reply(400, { error: 'invalid_grant' });
  return reply(200, {
    access_token: `access-${sub}`,
    expires_in: 3600,
    ...(google.withIdToken || isCode ? { id_token: idToken(sub) } : {}),
    ...(isCode ? { refresh_token: `new-${sub}` } : {}),
  });
}

async function call(handler: typeof refresh, body: object | undefined, cookies: Record<string, string> = {}, bearer?: string) {
  const result = { status: 0, body: {} as any, cookies: {} as Record<string, string>, raw: [] as string[] };
  const req = {
    method: 'POST',
    body,
    headers: {
      cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; '),
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    },
  };
  const res = {
    setHeader(_name: string, values: string[]) {
      result.raw = values;
      for (const value of values) {
        const [, name, content] = /^([^=]+)=([^;]*)/.exec(value)!;
        result.cookies[name] = content;
      }
    },
    status(code: number) {
      result.status = code;
      return this;
    },
    json(data: unknown) {
      result.body = data;
    },
  };
  await handler(req, res);
  return result;
}

beforeEach(() => {
  Object.assign(google, { owners: { ra: '1', rb: '2', old: '1' }, revoked: [], withIdToken: true, isDown: false });
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client');
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('session cookies', () => {
  it('gives each account its own HttpOnly cookie and leaves the others alone', async () => {
    const res = await call(exchange, { code: '2' }, { [`${OLD}_1`]: 'ra', [OLD]: 'old' });
    expect(res.cookies).toEqual({ [`${OLD}_2`]: 'new-2' });
    expect(res.raw[0]).toMatch(/Path=\/api\/auth; Max-Age=15552000; HttpOnly/);
    expect(res.body).toEqual({ access_token: 'access-2', expires_in: 3600 });
  });

  it('removes every other session after an unfinished sign-out of everyone', async () => {
    const res = await call(exchange, { code: '2', replace_all: true }, { [`${OLD}_1`]: 'ra', [OLD]: 'old', other: 'x' });
    expect(res.cookies).toEqual({ [`${OLD}_1`]: '', [OLD]: '', [`${OLD}_2`]: 'new-2' });
  });

  it('refreshes the account that was asked for', async () => {
    const cookies = { [`${OLD}_1`]: 'ra', [`${OLD}_2`]: 'rb' };
    expect((await call(refresh, { account: '1' }, cookies)).body.access_token).toBe('access-1');
    expect((await call(refresh, { account: '2' }, cookies)).body.access_token).toBe('access-2');
    expect((await call(refresh, { account: '3' }, cookies)).body).toMatchObject({ authenticated: false });
  });

  it.each([true, false])('moves a session from before to its own cookie (ID token: %s)', async (withIdToken) => {
    google.withIdToken = withIdToken;
    const res = await call(refresh, { account: '1' }, { [OLD]: 'old' });
    expect(res.body.access_token).toBe('access-1');
    expect(res.cookies).toEqual({ [`${OLD}_1`]: 'old', [OLD]: '' });
  });

  it('never gives one person the token of another', async () => {
    const res = await call(refresh, { account: '2' }, { [OLD]: 'old' });
    expect(res.body.access_token).toBeUndefined();
    expect(res.cookies).toEqual({});
  });

  it('restores an unknown user only if there is no doubt who it is', async () => {
    expect((await call(refresh, {}, { [OLD]: 'old' })).body.access_token).toBe('access-1');
    expect((await call(refresh, {}, { [`${OLD}_2`]: 'rb' })).body.access_token).toBe('access-2');
    const both = await call(refresh, {}, { [`${OLD}_1`]: 'ra', [`${OLD}_2`]: 'rb' });
    expect(both.body.authenticated).toBe(false);
  });

  it('answers a request without a body, as earlier versions of the app send', async () => {
    const cookies = { [OLD]: 'old' };
    expect((await call(refresh, undefined, cookies)).body.access_token).toBe('access-1');
    expect((await call(logout, undefined, cookies)).cookies).toEqual({ [OLD]: '' });
  });

  it('ignores an account ID that is not one', async () => {
    const res = await call(refresh, { account: '1; Path=/' }, { [`${OLD}_1`]: 'ra', [`${OLD}_2`]: 'rb' });
    expect(res.body.authenticated).toBe(false);
  });

  it('signs out one account only', async () => {
    const res = await call(logout, { account: '1' }, { [`${OLD}_1`]: 'ra', [`${OLD}_2`]: 'rb' });
    expect(google.revoked).toEqual(['ra']);
    expect(res.cookies).toEqual({ [`${OLD}_1`]: '' });
    expect(res.body).toEqual({ success: true, revoked: true });
  });

  it('signs out a session from before only if it belongs to that account', async () => {
    expect((await call(logout, { account: '1' }, { [OLD]: 'old' })).cookies).toHaveProperty(OLD, '');
    google.revoked = [];
    expect((await call(logout, { account: '2' }, { [OLD]: 'old' })).cookies).not.toHaveProperty(OLD);
    expect(google.revoked).toEqual([]);
  });

  it('fails, so that it is tried again, if it cannot tell whose session it is', async () => {
    google.isDown = true;
    const res = await call(logout, { account: '1' }, { [OLD]: 'old' });
    expect(res.status).toBe(500);
    expect(res.cookies).toEqual({});
  });

  it('signs out everyone', async () => {
    const res = await call(logout, {}, { [OLD]: 'old', [`${OLD}_1`]: 'ra', [`${OLD}_2`]: 'rb', other: 'x' });
    expect(google.revoked.sort()).toEqual(['old', 'ra', 'rb']);
    expect(res.cookies).toEqual({ [OLD]: '', [`${OLD}_1`]: '', [`${OLD}_2`]: '' });
  });

  it('uses the access token when the cookie is gone', async () => {
    expect((await call(logout, { account: '1' }, {}, 'access-1')).body.revoked).toBe(true);
    expect(google.revoked).toEqual(['access-1']);
  });
});

describe('saved accounts', () => {
  const asha = { id: '1', name: 'Asha', email: 'asha@example.com', picture: '' };
  const ben = { id: '2', name: 'Ben', email: 'ben@example.com', picture: '' };
  const open = () => {
    localStorage.setItem(KEYS.USER, JSON.stringify(asha));
    localStorage.setItem(KEYS.TOKEN, 'token-a');
    localStorage.setItem(KEYS.EXPIRES_AT, '123');
    localStorage.setItem(KEYS.SHEET_ID, 'sheet-a');
    localStorage.setItem(KEYS.LAST_SYNC, 'monday');
  };

  it('never carries the token or Sheet of one person over to another', () => {
    open();
    rememberActiveAccount();
    saveAccount(ben);
    expect(activateAccount('2')).toBe(true);
    expect(activeAccountId()).toBe('2');
    for (const key of [KEYS.TOKEN, KEYS.EXPIRES_AT, KEYS.SHEET_ID, KEYS.SHEET_URL, KEYS.LAST_SYNC]) {
      expect(localStorage.getItem(key)).toBeNull();
    }
    activateAccount('1');
    expect(localStorage.getItem(KEYS.SHEET_ID)).toBe('sheet-a');
    expect(localStorage.getItem(KEYS.LAST_SYNC)).toBe('monday');
    expect(localStorage.getItem(KEYS.TOKEN)).toBeNull();
  });

  it('keeps no token in the list', () => {
    open();
    rememberActiveAccount();
    expect(localStorage.getItem(KEYS.ACCOUNTS)).not.toContain('token-a');
  });

  it('updates an account instead of listing it twice, and forgets it', () => {
    open();
    rememberActiveAccount();
    saveAccount({ ...asha, name: 'Asha K' });
    expect(readAccounts()).toMatchObject([{ name: 'Asha K', sheetId: 'sheet-a' }]);
    forgetAccount('1');
    expect(readAccounts()).toEqual([]);
    expect(activateAccount('1')).toBe(false);
  });

  it('survives a damaged list', () => {
    localStorage.setItem(KEYS.ACCOUNTS, '{oops');
    expect(readAccounts()).toEqual([]);
  });

  it('remembers which sign-outs are unfinished', () => {
    addPendingLogout('1');
    addPendingLogout('2');
    addPendingLogout('1');
    expect(readPendingLogouts()).toEqual(['1', '2']);
    clearPendingLogout('1');
    expect(readPendingLogouts()).toEqual(['2']);
    addPendingLogout();
    expect(readPendingLogouts()).toBe('all');
    clearPendingLogout('2');
    expect(readPendingLogouts()).toEqual([]);
  });
});
