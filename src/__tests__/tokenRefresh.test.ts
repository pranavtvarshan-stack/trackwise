import { describe, expect, it } from 'vitest';
import { readRefresh } from '../services/tokenRefresh';

describe('what an answer to a token renewal means', () => {
  it('returns a new token', () => {
    expect(readRefresh(200, { access_token: 'abc', expires_in: 3599 })).toEqual({ token: 'abc', expiresIn: 3599 });
  });

  it.each([
    [200, { authenticated: false }],
    [400, { error: 'Token has been expired or revoked.' }],
    [401, null],
  ])('asks for a new sign-in after a clear no (%s)', (status, body) => {
    expect(readRefresh(status, body)).toEqual({ token: null, reason: 'signed-out' });
  });

  it.each([
    [500, { error: 'fetch failed' }],
    [503, null],
    [429, { error: 'Too many requests' }],
    [408, null],
    [200, null], // a login page of a public Wi-Fi, for example
  ])('keeps the session when the trouble will pass (%s)', (status, body) => {
    expect(readRefresh(status, body)).toEqual({ token: null, reason: 'unreachable' });
  });
});
