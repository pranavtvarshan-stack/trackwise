export type TokenResult =
  | { token: string; expiresIn?: number; reason?: undefined }
  /** `unreachable` passes by itself. `signed-out` needs a new sign-in. */
  | { token: null; reason: 'signed-out' | 'unreachable' | 'other-account' };

/** What an answer of /api/auth/refresh means. Only a clear "no" counts as signed out. */
export function readRefresh(status: number, body: any): TokenResult {
  if (status === 200 && body?.access_token) return { token: body.access_token, expiresIn: body.expires_in };
  const isRefused = status >= 400 && status < 500 && status !== 408 && status !== 429;
  if (isRefused || (status === 200 && body?.authenticated === false)) return { token: null, reason: 'signed-out' };
  return { token: null, reason: 'unreachable' };
}
