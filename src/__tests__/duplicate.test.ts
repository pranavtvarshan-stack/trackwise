import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../constants/defaults';
import { canRepeat, duplicateOf } from '../utils/duplicate';
import { makeAccount, makeTx } from './helpers';

const accounts = [makeAccount('hdfc'), makeAccount('cash', { type: 'cash' }), makeAccount('old', { isArchived: true })];

describe('repeating a transaction', () => {
  it('copies what was entered, dated today, without the receipt or links to the original', () => {
    const tx = makeTx({
      notes: 'Weekly', tags: ['home'], receiptUrl: 'data:image/png;base64,AA', receiptDriveId: 'x', receiptRev: 2, importKey: 'k',
      recurringId: 'r', owed: [{ id: 'o', person: 'Asha', amount: 10 }], settles: 'z', rev: 9,
    });
    const copy = duplicateOf(tx, '2026-12-20');
    expect(copy).toEqual({
      title: tx.title, amount: tx.amount, type: 'expense', categoryId: tx.categoryId, date: '2026-12-20', accountId: 'hdfc',
      transferToAccountId: undefined, paymentMethod: 'UPI', notes: 'Weekly', tags: ['home'], splits: undefined,
    });
    expect(copy.tags).not.toBe(tx.tags);
  });
  it('saves at once only when the account, method and category still go together', () => {
    const ok = (o: Parameters<typeof makeTx>[0]) => canRepeat(makeTx(o), accounts, DEFAULT_CATEGORIES);
    expect(ok({})).toBe(true);
    expect(ok({ accountId: 'old' })).toBe(false);
    expect(ok({ accountId: 'cash' })).toBe(false); // online payment from cash
    expect(ok({ accountId: 'cash', paymentMethod: 'Cash' })).toBe(true);
    expect(ok({ categoryId: 'gone' })).toBe(false);
    expect(ok({ type: 'transfer', transferToAccountId: 'cash' })).toBe(true);
    expect(ok({ type: 'transfer', transferToAccountId: 'old' })).toBe(false);
  });
});
