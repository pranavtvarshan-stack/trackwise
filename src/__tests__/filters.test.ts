import { describe, expect, it } from 'vitest';
import { matchesAmountAndReceipt, parseAmountFilter } from '../utils/filters';
import { makeTx } from './helpers';

const txs = [
  makeTx({ id: 'small', amount: 99.99 }),
  makeTx({ id: 'local', amount: 100, receiptUrl: 'data:image/png;base64,AA' }),
  makeTx({ id: 'drive', amount: 500, receiptDriveId: 'f1' }),
  makeTx({ id: 'removed', amount: 501, receiptDriveId: 'f2', receiptDeleted: true }),
];
const ids = (f: Partial<Parameters<typeof matchesAmountAndReceipt>[1]>) =>
  txs.filter((t) => matchesAmountAndReceipt(t, { receipt: 'all', ...f })).map((t) => t.id);

describe('amount and receipt filters', () => {
  it('includes both ends, and either end can be left out', () => {
    expect(ids({ minAmount: 100, maxAmount: 500 })).toEqual(['local', 'drive']);
    expect(ids({ minAmount: 500 })).toEqual(['drive', 'removed']);
    expect(ids({ maxAmount: 99.99 })).toEqual(['small']);
    expect(ids({ minAmount: 500, maxAmount: 100 })).toEqual([]);
    expect(ids({})).toHaveLength(4);
  });
  it('finds receipts kept only in Drive, and not removed ones', () => {
    expect(ids({ receipt: 'with' })).toEqual(['local', 'drive']);
    expect(ids({ receipt: 'without', minAmount: 100 })).toEqual(['removed']);
  });
  it('reads typed limits', () => {
    expect(['', ' ', '-5', 'abc', '0', '12.5'].map(parseAmountFilter)).toEqual([undefined, undefined, undefined, undefined, 0, 12.5]);
  });
});
