import { describe, it, expect } from 'vitest';
import { monthPeriod, weekPeriod, daysBetween, addDays, isIsoDate, isoDateInZone } from '../src/index.ts';

describe('calendar', () => {
  it('validates dates', () => {
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-02-28')).toBe(true);
  });
  it('does day maths across month ends', () => {
    expect(daysBetween('2026-11-01', '2026-11-30')).toBe(29);
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
  it('builds month periods, including salary-cycle months', () => {
    expect(monthPeriod('2026-11-15')).toEqual({ start: '2026-11-01', end: '2026-11-30' });
    expect(monthPeriod('2026-02-10')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(monthPeriod('2026-11-10', 25)).toEqual({ start: '2026-10-25', end: '2026-11-24' });
    expect(monthPeriod('2026-01-10', 25)).toEqual({ start: '2025-12-25', end: '2026-01-24' });
  });
  it('builds Monday-Sunday weeks', () => {
    expect(weekPeriod('2026-12-13')).toEqual({ start: '2026-12-07', end: '2026-12-13' });
  });
  it('resolves the local date across the IST midnight boundary', () => {
    expect(isoDateInZone(Date.UTC(2026, 10, 30, 18, 29), 'Asia/Kolkata')).toBe('2026-11-30');
    expect(isoDateInZone(Date.UTC(2026, 10, 30, 19, 0), 'Asia/Kolkata')).toBe('2026-12-01');
  });
});
