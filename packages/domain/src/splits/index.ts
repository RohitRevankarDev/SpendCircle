import { allocate, assertPaise, MoneyError, type Paise } from '../money/index.ts';

export interface Share {
  userId: string;
  amountPaise: Paise;
}

function uniqueSorted(ids: readonly string[]): string[] {
  const u = [...new Set(ids)].sort();
  if (u.length === 0) throw new MoneyError('at least one member is required');
  return u;
}

/** Equal split. Leftover paise go to the first members in sorted-id order (deterministic). */
export function equalSplit(totalPaise: Paise, memberIds: readonly string[]): Share[] {
  const ids = uniqueSorted(memberIds);
  const parts = allocate(totalPaise, ids.map(() => 1));
  return ids.map((userId, i) => ({ userId, amountPaise: parts[i] as Paise }));
}

/** Weighted split (e.g. 2:1:1) using largest remainder. */
export function weightedSplit(totalPaise: Paise, weights: readonly { userId: string; weight: number }[]): Share[] {
  const ids = weights.map((w) => w.userId);
  if (new Set(ids).size !== ids.length) throw new MoneyError('duplicate member in split');
  const parts = allocate(totalPaise, weights.map((w) => w.weight));
  return weights.map((w, i) => ({ userId: w.userId, amountPaise: parts[i] as Paise }));
}

/** Custom split: caller supplies exact amounts, which must sum to the total. */
export function customSplit(totalPaise: Paise, shares: readonly Share[]): Share[] {
  assertPaise(totalPaise, 'total');
  if (new Set(shares.map((s) => s.userId)).size !== shares.length) throw new MoneyError('duplicate member in split');
  let sum = 0;
  for (const s of shares) {
    assertPaise(s.amountPaise, 'share');
    if (s.amountPaise < 0) throw new MoneyError('share must not be negative');
    sum += s.amountPaise;
  }
  if (sum !== totalPaise) throw new MoneyError(`custom shares sum to ${sum}, expected ${totalPaise}`);
  return shares.map((s) => ({ ...s }));
}

export interface SharedExpense {
  paidBy: string;
  amountPaise: Paise;
  splits: readonly Share[];
}
export interface Settlement {
  from: string; // paid money
  to: string; // received money
  amountPaise: Paise;
}

/** Net position per member. Positive = is owed money; negative = owes money. Always sums to 0. */
export function netBalances(expenses: readonly SharedExpense[], settlements: readonly Settlement[] = []): Record<string, Paise> {
  const net: Record<string, Paise> = {};
  const bump = (id: string, v: Paise) => {
    net[id] = (net[id] ?? 0) + v;
  };
  for (const e of expenses) {
    const total = e.splits.reduce((a, s) => a + s.amountPaise, 0);
    if (total !== e.amountPaise) throw new MoneyError('expense splits do not sum to the expense amount');
    bump(e.paidBy, e.amountPaise);
    for (const s of e.splits) bump(s.userId, -s.amountPaise);
  }
  for (const s of settlements) {
    bump(s.from, s.amountPaise);
    bump(s.to, -s.amountPaise);
  }
  return net;
}

export interface Transfer {
  from: string;
  to: string;
  amountPaise: Paise;
}

/** Greedy debt simplification: at most (members - 1) payments, deterministic ordering. */
export function simplifyDebts(net: Readonly<Record<string, Paise>>): Transfer[] {
  const entries = Object.entries(net);
  if (entries.reduce((a, [, v]) => a + v, 0) !== 0) throw new MoneyError('balances must sum to zero');
  const debtors = entries.filter(([, v]) => v < 0).map(([id, v]) => ({ id, amt: -v }));
  const creditors = entries.filter(([, v]) => v > 0).map(([id, v]) => ({ id, amt: v }));
  const order = (a: { id: string; amt: number }, b: { id: string; amt: number }) => (b.amt - a.amt) || (a.id < b.id ? -1 : 1);
  debtors.sort(order);
  creditors.sort(order);
  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i]!;
    const c = creditors[j]!;
    const pay = Math.min(d.amt, c.amt);
    out.push({ from: d.id, to: c.id, amountPaise: pay });
    d.amt -= pay;
    c.amt -= pay;
    if (d.amt === 0) i++;
    if (c.amt === 0) j++;
  }
  return out;
}
