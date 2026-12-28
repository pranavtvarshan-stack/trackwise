const REFRESH_COOKIE_NAME = 'trackwise_refresh_token';
/** Several people can be signed in, each with their own cookie. The name without an ID is from before that. */
const cookieNameFor = (account: string) => `${REFRESH_COOKIE_NAME}_${account}`;
const isAccountId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);

function parseCookies(cookieHeader?: string): Record<string, string> {
  const list: Record<string, string> = {};
  if (!cookieHeader) return list;
  cookieHeader.split(';').forEach((cookie) => {
    const parts = cookie.split('=');
    const name = parts[0]?.trim();
    if (!name) return;
    const value = parts.slice(1).join('=').trim();
    list[name] = decodeURIComponent(value);
  });
  return list;
}

function serializeCookie(
  name: string,
  val: string,
  options: {
    maxAge?: number;
    path?: string;
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: 'Lax' | 'Strict' | 'None';
  } = {}
): string {
  const parts = [`${name}=${encodeURIComponent(val)}`];
  if (options.path) parts.push(`Path=${options.path}`);
  if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
  if (options.httpOnly) parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  if (options.sameSite) parts.push(`SameSite=${options.sameSite}`);
  return parts.join('; ');
}

async function getRequestBody(req: any): Promise<any> {
  if (req.body) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch {
        return {};
      }
    }
    return req.body;
  }
  // Earlier versions of the app send no body, so there is nothing to wait for
  if (!Number(req.headers?.['content-length'])) return {};
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk: any) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res: any, status: number, data: any) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(status).json(data);
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function isSecureConnection(req: any): boolean {
  if (process.env.NODE_ENV === 'production') return true;
  const proto = req.headers?.['x-forwarded-proto'];
  if (proto === 'https') return true;
  return false;
}

/** True only when Google confirms that access was removed. */
async function revokeWithGoogle(token?: string): Promise<boolean> {
  if (!token) return false;
  try {
    const response = await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }).toString(),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Whether the old cookie, which does not say whose it is, belongs to this account. Also true if it no
 * longer works. Throws if Google cannot be asked, so that the browser tries again later.
 */
async function isTokenOf(account: string, refreshToken: string): Promise<boolean> {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id:
        process.env.VITE_GOOGLE_CLIENT_ID ||
        process.env.GOOGLE_CLIENT_ID ||
        process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
        '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }).toString(),
  });
  const { access_token, error } = await response.json();
  if (error === 'invalid_grant') return true;
  if (!access_token) throw new Error('Google could not confirm whose session this is.');
  const profile = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  const { sub } = await profile.json();
  if (!sub) throw new Error('Google could not confirm whose session this is.');
  return sub === account;
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const cookies = parseCookies(req.headers?.cookie);
    const bearer = /^Bearer (.+)$/.exec(req.headers?.authorization || '')?.[1];

    // One account, or everyone who is signed in here
    const { account } = await getRequestBody(req);
    const signedIn = Object.keys(cookies).filter((name) => name.startsWith(REFRESH_COOKIE_NAME) && cookies[name]);
    let ending = signedIn;
    if (isAccountId(account)) {
      const own = cookieNameFor(account);
      const old = cookies[REFRESH_COOKIE_NAME];
      ending = [own];
      if (!cookies[own] && old && (await isTokenOf(account, old))) ending.push(REFRESH_COOKIE_NAME);
    }

    // Revoking either token removes the whole grant. The access token is only a
    // fallback for when the refresh cookie is missing or no longer valid.
    const results = await Promise.all(ending.map((name) => revokeWithGoogle(cookies[name])));
    const isOne = isAccountId(account) || ending.length <= 1;
    const revoked = isOne
      ? results.some(Boolean) || (await revokeWithGoogle(bearer))
      : results.every(Boolean);

    // Clear the HttpOnly cookies
    const names = isAccountId(account) ? ending : [...new Set([...ending, REFRESH_COOKIE_NAME])];
    res.setHeader(
      'Set-Cookie',
      names.map((name) =>
        serializeCookie(name, '', {
          path: '/api/auth',
          httpOnly: true,
          secure: isSecureConnection(req),
          sameSite: 'Lax',
          maxAge: 0,
        })
      )
    );

    return sendJson(res, 200, { success: true, revoked });
  } catch (err: any) {
    return sendJson(res, 500, {
      error: err.message || 'Internal error during logout',
    });
  }
}
