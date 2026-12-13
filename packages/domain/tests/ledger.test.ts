import { describe, it, expect } from 'vitest';
import { computeAccountBalances, validateTransaction, validateRefund, toSpendEntries, type LedgerTransaction } from '../src/index.ts';

const tx = (o: Partial<LedgerTransaction> & Pick<LedgerTransaction, 'id' | 'type' | 'amountPaise'>): LedgerTransaction => ({
  accountId: 'A', verification: 'confirmed', occurredOn: '2026-12-01', ...o,
});

describe('account balances', () => {
  const txs = [
    tx({ id: '1', type: 'income', amountPaise: 50000 }),
    tx({ id: '2', type: 'expense', amountPaise: 20000 }),
    tx({ id: '3', type: 'transfer', amountPaise: 30000, toAccountId: 'B' }),
    tx({ id: '4', type: 'refund', amountPaise: 5000 }),
    tx({ id: '5', type: 'expense', amountPaise: 1000, verification: 'provisional' }),
  ];
  it('applies each transaction once per affected account', () => {
    const b = computeAccountBalances({ A: 100000, B: 0 }, txs);
    expect(b).toEqual({ A: 105000, B: 30000 });
  });
  it('transfers do not change the total', () => {
    const b = computeAccountBalances({ A: 100000, B: 0 }, txs);
    expect(b.A! + b.B!).toBe(100000 + 50000 - 20000 + 5000);
  });
  it('includes provisional only when asked', () => {
    expect(computeAccountBalances({ A: 100000, B: 0 }, txs, { includeProvisional: true }).A).toBe(104000);
  });
  it('ignores reversed records and handles adjustments', () => {
    const more = [
      tx({ id: '6', type: 'expense', amountPaise: 9999, reversed: true }),
      tx({ id: '7', type: 'adjustment', amountPaise: 700, direction: 'out' }),
      tx({ id: '8', type: 'adjustment', amountPaise: 200, direction: 'in' }),
    ];
    expect(computeAccountBalances({ A: 1000 }, more).A).toBe(500);
  });
});

describe('validateTransaction', () => {
  it('accepts a valid expense', () => {
    expect(validateTransaction(tx({ id: '1', type: 'expense', amountPaise: 100 }))).toEqual([]);
  });
  it('rejects bad amounts, transfers and adjustments', () => {
    expect(validateTransaction(tx({ id: '1', type: 'expense', amountPaise: 0 })).length).toBe(1);
    expect(validateTransaction(tx({ id: '1', type: 'transfer', amountPaise: 5, toAccountId: 'A' })).length).toBe(1);
    expect(validateTransaction(tx({ id: '1', type: 'transfer', amountPaise: 5 })).length).toBe(1);
    expect(validateTransaction(tx({ id: '1', type: 'adjustment', amountPaise: 5 })).length).toBe(1);
    expect(validateTransaction(tx({ id: '1', type: 'income', amountPaise: 5, toAccountId: 'B' })).length).toBe(1);
  });
});

describe('validateRefund', () => {
  const exp = { type: 'expense' as const, amountPaise: 10000 };
  it('blocks refunds beyond the original amount, cumulatively', () => {
    expect(validateRefund({ amountPaise: 5000 }, exp, [6000]).length).toBe(1);
    expect(validateRefund({ amountPaise: 4000 }, exp, [6000])).toEqual([]);
  });
  it('requires an un-reversed expense', () => {
    expect(validateRefund({ amountPaise: 1 }, { type: 'income', amountPaise: 10000 }, []).length).toBe(1);
    expect(validateRefund({ amountPaise: 1 }, { ...exp, reversed: true }, []).length).toBe(1);
  });
});

describe('toSpendEntries', () => {
  it('counts expenses and refunds only', () => {
    const entries = toSpendEntries([
      tx({ id: '1', type: 'expense', amountPaise: 100 }),
      tx({ id: '2', type: 'refund', amountPaise: 30 }),
      tx({ id: '3', type: 'transfer', amountPaise: 999, toAccountId: 'B' }),
      tx({ id: '4', type: 'income', amountPaise: 999 }),
    ]);
    expect(entries.map((e) => e.netPaise)).toEqual([100, -30]);
  });
});
