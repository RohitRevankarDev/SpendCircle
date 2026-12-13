import { describe, it, expect } from 'vitest';
import { equalSplit, customSplit, weightedSplit, netBalances, simplifyDebts } from '../src/index.ts';

describe('splits', () => {
  it('splits equally with deterministic leftover paise', () => {
    expect(equalSplit(10000, ['c', 'a', 'b'])).toEqual([
      { userId: 'a', amountPaise: 3334 }, { userId: 'b', amountPaise: 3333 }, { userId: 'c', amountPaise: 3333 },
    ]);
  });
  it('splits by weight', () => {
    expect(weightedSplit(10000, [{ userId: 'a', weight: 2 }, { userId: 'b', weight: 1 }, { userId: 'c', weight: 1 }]).map((s) => s.amountPaise)).toEqual([5000, 2500, 2500]);
  });
  it('rejects custom splits that do not add up', () => {
    expect(() => customSplit(1000, [{ userId: 'a', amountPaise: 400 }, { userId: 'b', amountPaise: 500 }])).toThrow();
    expect(customSplit(1000, [{ userId: 'a', amountPaise: 400 }, { userId: 'b', amountPaise: 600 }]).length).toBe(2);
  });
});

describe('balances and debt simplification', () => {
  const eq = (paidBy: string, amountPaise: number, ids: string[]) => ({ paidBy, amountPaise, splits: equalSplit(amountPaise, ids) });
  const expenses = [eq('A', 3000, ['A', 'B', 'C']), eq('B', 600, ['A', 'B', 'C'])];

  it('nets to zero and simplifies', () => {
    const net = netBalances(expenses);
    expect(net).toEqual({ A: 1800, B: -600, C: -1200 });
    expect(simplifyDebts(net)).toEqual([
      { from: 'C', to: 'A', amountPaise: 1200 }, { from: 'B', to: 'A', amountPaise: 600 },
    ]);
  });
  it('applies settlements', () => {
    const net = netBalances(expenses, [{ from: 'B', to: 'A', amountPaise: 600 }]);
    expect(net).toEqual({ A: 1200, B: 0, C: -1200 });
    expect(simplifyDebts(net)).toEqual([{ from: 'C', to: 'A', amountPaise: 1200 }]);
  });
  it('handles chains and settled groups', () => {
    expect(simplifyDebts({ A: -100, B: 0, C: 100 })).toEqual([{ from: 'A', to: 'C', amountPaise: 100 }]);
    expect(simplifyDebts({ A: 0, B: 0 })).toEqual([]);
  });
  it('rejects expenses whose splits do not sum', () => {
    expect(() => netBalances([{ paidBy: 'A', amountPaise: 100, splits: [{ userId: 'A', amountPaise: 50 }] }])).toThrow();
  });
});
