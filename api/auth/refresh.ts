const REFRESH_COOKIE_NAME = 'trackwise_refresh_token';
/** Several people can be signed in, each with their own cookie. The name without an ID is from before that. */
const cookieNameFor = (account: string) => `${REFRESH_COOKIE_NAME}_${account}`;
const isAccountId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
const REFRESH_COOKIE_MAX_AGE = 180 * 24 * 60 * 60; // 180 days in seconds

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

/** The Google user ID. The ID token came straight from Google over HTTPS, so its signature need not be checked. */
function accountIdOf(tokenData: any): string | null {
  try {
    const { sub } = JSON.parse(Buffer.from(tokenData.id_token.split('.')[1], 'base64url').toString('utf8'));
    return isAccountId(sub) ? sub : null;
  } catch {
    return null;
  }
}

/** Whose token this is: read from Google's answer, or asked from Google if the answer does not say. */
async function findAccountId(tokenData: any): Promise<string | null> {
  const known = accountIdOf(tokenData);
  if (known) return known;
  try {
    const response = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const { sub } = await response.json();
    return response.ok && isAccountId(sub) ? sub : null;
  } catch {
    return null;
  }
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const cookies = parseCookies(req.headers?.cookie);
    const { account } = await getRequestBody(req);
    let cookieName = REFRESH_COOKIE_NAME;
    if (isAccountId(account)) {
      if (cookies[cookieNameFor(account)]) cookieName = cookieNameFor(account);
    } else {
      // The browser does not know who was signed in. Restore them only if there is no doubt.
      const signedIn = Object.keys(cookies).filter((name) => name.startsWith(cookieNameFor('')) && cookies[name]);
      if (signedIn.length === 1) cookieName = signedIn[0];
    }
    const refreshToken = cookies[cookieName];

    if (!refreshToken) {
      return sendJson(res, 200, {
        authenticated: false,
        message: 'No active session or refresh token found.',
      });
    }

    const clientId =
      process.env.VITE_GOOGLE_CLIENT_ID ||
      process.env.GOOGLE_CLIENT_ID ||
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
      return sendJson(res, 500, {
        error:
          'Server configuration error: GOOGLE_CLIENT_SECRET or VITE_GOOGLE_CLIENT_ID missing in Vercel environment variables.',
      });
    }

    const refreshParams = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });

    const googleResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: refreshParams.toString(),
    });

    const tokenData = await googleResponse.json();

    if (!googleResponse.ok || tokenData.error) {
      const errorMsg =
        tokenData.error_description || tokenData.error || 'Failed to refresh access token';
      return sendJson(res, googleResponse.status || 401, { error: errorMsg });
    }

    const { access_token, expires_in, refresh_token: newRefreshToken } = tokenData;

    const cookieHeaders: string[] = [];
    const setCookie = (name: string, value: string, maxAge: number) =>
      cookieHeaders.push(
        serializeCookie(name, value, {
          path: '/api/auth',
          httpOnly: true,
          secure: isSecureConnection(req),
          sameSite: 'Lax',
          maxAge,
        })
      );

    if (cookieName === REFRESH_COOKIE_NAME && isAccountId(account)) {
      // The old cookie does not say whose it is. Never hand one person's token to another.
      if ((await findAccountId(tokenData)) !== account) {
        return sendJson(res, 200, { authenticated: false, message: 'This account is not signed in.' });
      }
      setCookie(cookieNameFor(account), newRefreshToken || refreshToken, REFRESH_COOKIE_MAX_AGE);
      setCookie(REFRESH_COOKIE_NAME, '', 0);
    } else if (newRefreshToken) {
      // Google occasionally issues a rotated refresh token
      setCookie(cookieName, newRefreshToken, REFRESH_COOKIE_MAX_AGE);
    }
    if (cookieHeaders.length > 0) res.setHeader('Set-Cookie', cookieHeaders);

    return sendJson(res, 200, {
      access_token,
      expires_in: expires_in || 3599,
    });
  } catch (err: any) {
    return sendJson(res, 500, {
      error: err.message || 'Internal server error during silent token refresh',
    });
  }
}
