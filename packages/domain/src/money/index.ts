/** All money is an integer number of paise. 1 rupee = 100 paise. No floats, ever. */
export type Paise = number;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

export function assertPaise(v: unknown, label = 'amount'): asserts v is Paise {
  if (typeof v !== 'number' || !Number.isSafeInteger(v)) {
    throw new MoneyError(`${label} must be a safe integer number of paise`);
  }
}

export function addPaise(a: Paise, b: Paise): Paise {
  assertPaise(a);
  assertPaise(b);
  const r = a + b;
  assertPaise(r, 'sum');
  return r;
}

export function subPaise(a: Paise, b: Paise): Paise {
  return addPaise(a, -b);
}

export function sumPaise(values: readonly Paise[]): Paise {
  return values.reduce<Paise>((acc, v) => addPaise(acc, v), 0);
}

/**
 * Parse a user-typed rupee string ("150.50", "₹1,00,000", "Rs. 20") into paise.
 * At most two decimal places are accepted; anything finer is rejected, not rounded.
 */
export function parseRupees(input: string): Paise {
  const cleaned = input
    .trim()
    .replace(/^(-)?\s*(?:₹|rs\.?|inr)\s*/i, '$1')
    .replace(/,/g, '');
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!m) throw new MoneyError(`Invalid rupee amount: "${input}"`);
  const magnitude = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  assertPaise(magnitude, 'amount');
  return m[1] && magnitude !== 0 ? -magnitude : magnitude;
}

function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last3}`;
}

export interface FormatOptions {
  symbol?: boolean;
  /** 'always' -> ₹150.00, 'auto' -> ₹150 when there are no paise. */
  fraction?: 'always' | 'auto';
}

/** Format paise using Indian digit grouping: 10000050 -> ₹1,00,000.50 */
export function formatINR(paise: Paise, opts: FormatOptions = {}): string {
  assertPaise(paise);
  const { symbol = true, fraction = 'always' } = opts;
  const abs = Math.abs(paise);
  const rupees = Math.trunc(abs / 100);
  const p = abs % 100;
  const frac = fraction === 'auto' && p === 0 ? '' : `.${String(p).padStart(2, '0')}`;
  return `${paise < 0 ? '-' : ''}${symbol ? '₹' : ''}${groupIndian(String(rupees))}${frac}`;
}

/** Exact floor division for non-negative n and positive d (BigInt-backed, no float error). */
export function floorDiv(n: Paise, d: number): Paise {
  assertPaise(n);
  if (!Number.isSafeInteger(d) || d <= 0) throw new MoneyError('divisor must be a positive integer');
  if (n < 0) throw new MoneyError('floorDiv expects a non-negative numerator');
  return Number(BigInt(n) / BigInt(d));
}

/** Divide and round half away from zero. Explicit rounding rule used across the product. */
export function divideRoundHalfUp(n: Paise, d: number): Paise {
  assertPaise(n);
  if (!Number.isSafeInteger(d) || d <= 0) throw new MoneyError('divisor must be a positive integer');
  const sign = n < 0 ? -1n : 1n;
  const a = BigInt(Math.abs(n));
  const q = (2n * a + BigInt(d)) / (2n * BigInt(d));
  return Number(sign * q);
}

/**
 * Split `total` across weights using the largest-remainder method.
 * Result always sums to `total` exactly. Ties go to the lowest index.
 */
export function allocate(total: Paise, weights: readonly number[]): Paise[] {
  assertPaise(total, 'total');
  if (total < 0) throw new MoneyError('allocate expects a non-negative total');
  if (weights.length === 0) throw new MoneyError('allocate needs at least one weight');
  if (weights.some((w) => !Number.isSafeInteger(w) || w < 0)) {
    throw new MoneyError('weights must be non-negative integers');
  }
  const sumW = weights.reduce((a, w) => a + w, 0);
  if (sumW <= 0) throw new MoneyError('weights must not all be zero');

  const T = BigInt(total);
  const S = BigInt(sumW);
  const bases = weights.map((w) => (T * BigInt(w)) / S);
  const rems = weights.map((w, i) => ({ i, r: (T * BigInt(w)) % S }));
  let leftover = Number(T - bases.reduce((a, b) => a + b, 0n));
  rems.sort((x, y) => (x.r === y.r ? x.i - y.i : x.r > y.r ? -1 : 1));
  const out = bases.map(Number);
  for (const { i } of rems) {
    if (leftover === 0) break;
    out[i] = (out[i] as number) + 1;
    leftover -= 1;
  }
  return out;
}
