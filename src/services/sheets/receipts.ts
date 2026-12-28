import { Transaction } from '../../types';
import { googleFetch, TOKEN_EXPIRED } from './googleApi';
import { MAX_INLINE_RECEIPT_CHARS } from './schema';

const DATA_URL = /^data:(image\/[\w.+-]+);base64,(.+)$/s;

/** Saves a receipt image to the user's Drive. The drive.file scope covers files the app creates. */
async function uploadReceipt(accessToken: string, tx: Transaction): Promise<string> {
  const match = DATA_URL.exec(tx.receiptUrl ?? '');
  if (!match) throw new Error('Unsupported receipt format');
  const [, mimeType, base64] = match;
  const boundary = `trackwise-${tx.id.replace(/[^\w-]/g, '')}`;
  const metadata = {
    name: `TrackWise receipt ${tx.date} ${tx.id.slice(0, 8)}`,
    mimeType,
    appProperties: { trackwiseTransactionId: tx.id.slice(0, 80) },
  };
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: ${mimeType}\r\nContent-Transfer-Encoding: base64\r\n\r\n${base64}\r\n` +
    `--${boundary}--`;
  const res = await googleFetch(
    accessToken,
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    'Uploading a receipt',
    { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body }
  );
  const data = await res.json();
  if (!data.id) throw new Error('Drive did not return a file ID');
  return data.id;
}

async function downloadReceipt(accessToken: string, fileId: string): Promise<string> {
  const res = await googleFetch(
    accessToken,
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    'Downloading a receipt'
  );
  const mimeType = res.headers.get('content-type')?.split(';')[0] ?? '';
  if (!mimeType.startsWith('image/')) throw new Error('Receipt file is not an image');
  const bytes = new Uint8Array(await res.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

/**
 * Uploads receipts too large for a Sheets cell and downloads ones added on other devices.
 * A receipt that fails stays as it is and is retried on the next sync; it never blocks the ledger.
 */
export async function syncReceiptFiles(
  accessToken: string,
  transactions: Transaction[]
): Promise<{ transactions: Transaction[]; downloaded: boolean; failedUploads: number }> {
  const result: Transaction[] = [];
  let downloaded = false;
  let failedUploads = 0;
  for (const tx of transactions) {
    let next = tx;
    if (!tx.isDeleted && !tx.receiptDeleted) {
      try {
        if (tx.receiptUrl && !tx.receiptDriveId && tx.receiptUrl.length > MAX_INLINE_RECEIPT_CHARS) {
          next = { ...tx, receiptDriveId: await uploadReceipt(accessToken, tx) };
        } else if (!tx.receiptUrl && tx.receiptDriveId) {
          next = { ...tx, receiptUrl: await downloadReceipt(accessToken, tx.receiptDriveId) };
          downloaded = true;
        }
      } catch (err) {
        if (err instanceof Error && err.message === TOKEN_EXPIRED) throw err;
        if (tx.receiptUrl) failedUploads++;
        console.warn('[TrackWise Sync] Receipt skipped:', err);
      }
    }
    result.push(next);
  }
  return { transactions: result, downloaded, failedUploads };
}
