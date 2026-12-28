export const TOKEN_EXPIRED = 'TOKEN_EXPIRED';
export const SHEET_NOT_FOUND = 'SHEET_NOT_FOUND';
const SHEET_FULL =
  'Your Google Sheet is full, so new changes are not backed up there. They are still saved on this device. ' +
  'Download a backup, then delete tabs you added, or empty rows and columns, from the Sheet.';

/** Authenticated Google API call. Throws on any failure, so a failed write is never mistaken for a sync. */
export async function googleFetch(
  accessToken: string,
  url: string,
  what: string,
  init: RequestInit = {}
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, ...(init.headers as Record<string, string> | undefined) },
  });
  if (res.ok) return res;
  if (res.status === 401) throw new Error(TOKEN_EXPIRED);
  if (res.status === 404 && url.startsWith('https://sheets.googleapis.com/')) throw new Error(SHEET_NOT_FOUND);
  const details = await res.text().catch(() => '');
  console.error(`[TrackWise Sync] ${what} failed:`, res.status, details);
  if (res.status === 400 && /above the limit of [\d,]+ cells/i.test(details)) throw new Error(SHEET_FULL);
  if (res.status === 403) {
    throw new Error('Google denied access to your Drive. Sign in again and keep the Google Drive permission ticked.');
  }
  if (res.status === 429) throw new Error('Google Sheets is busy. TrackWise will try again shortly.');
  throw new Error(`${what} failed (${res.status}).`);
}

export const jsonPost = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
