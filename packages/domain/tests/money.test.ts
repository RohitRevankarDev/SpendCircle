import { describe, it, expect } from 'vitest';
import { parseRupees, formatINR, allocate, floorDiv, divideRoundHalfUp, addPaise, sumPaise } from '../src/index.ts';

describe('parseRupees', () => {
  it('converts rupee strings to exact paise', () => {
    expect(parseRupees('150.50')).toBe(15050);
    expect(parseRupees('₹1,00,000')).toBe(10000000);
    expect(parseRupees('Rs. 20')).toBe(2000);
    expect(parseRupees('0.5')).toBe(50);
    expect(parseRupees('-20.10')).toBe(-2010);
  });
  it('rejects sub-paise precision and junk instead of rounding', () => {
    expect(() => parseRupees('12.345')).toThrow();
    expect(() => parseRupees('')).toThrow();
    expect(() => parseRupees('abc')).toThrow();
  });
  it('is exact where floats are not (0.1 + 0.2)', () => {
    expect(addPaise(parseRupees('0.10'), parseRupees('0.20'))).toBe(parseRupees('0.30'));
  });
});

describe('formatINR', () => {
  it('uses Indian digit grouping', () => {
    expect(formatINR(10000050)).toBe('₹1,00,000.50');
    expect(formatINR(123456789)).toBe('₹12,34,567.89');
    expect(formatINR(0)).toBe('₹0.00');
    expect(formatINR(-15050)).toBe('-₹150.50');
    expect(formatINR(15000, { fraction: 'auto' })).toBe('₹150');
  });
});

describe('arithmetic', () => {
  it('refuses unsafe integers', () => {
    expect(() => addPaise(Number.MAX_SAFE_INTEGER, 1)).toThrow();
    expect(sumPaise([1, 2, 3])).toBe(6);
  });
  it('floorDiv and half-up rounding are explicit', () => {
    expect(floorDiv(7, 2)).toBe(3);
    expect(divideRoundHalfUp(5, 2)).toBe(3);
    expect(divideRoundHalfUp(4, 3)).toBe(1);
    expect(divideRoundHalfUp(-5, 2)).toBe(-3);
  });
});

describe('allocate (largest remainder)', () => {
  it('always sums to the total and gives leftovers to the first slots', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(1, [1, 1])).toEqual([1, 0]);
    expect(allocate(10000, [50, 30, 20])).toEqual([5000, 3000, 2000]);
    const parts = allocate(999_999_937, [3, 5, 7, 11]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(999_999_937);
  });
  it('rejects all-zero weights', () => {
    expect(() => allocate(100, [0, 0])).toThrow();
  });
});
