import { describe, it, expect } from 'vitest';
import { computeDailyAllowance, carryForwardFor, alertLevelFor, thresholdsCrossed, budgetProgress, type DailyAllowanceInput, type SpendEntry } from '../src/index.ts';

const base: DailyAllowanceInput = {
  today: '2026-11-01', periodStart: '2026-11-01', periodEnd: '2026-11-30',
  incomePaise: 10_000_000, fixedExpensesPaise: 2_500_000, savingsPaise: 2_000_000, otherCommitmentsPaise: 1_000_000,
  spending: [],
};
const spend = (date: string, netPaise: number, verification: SpendEntry['verification'] = 'confirmed', isCommitment = false): SpendEntry => ({ date, netPaise, verification, isCommitment });

describe('daily allowance', () => {
  it('matches the worked example: ₹1,00,000 income -> ₹45,000 pool -> ₹1,500/day', () => {
    const r = computeDailyAllowance(base);
    expect(r.status).toBe('ok');
    expect(r.flexiblePoolPaise).toBe(4_500_000);
    expect(r.plannedDailyAllowancePaise).toBe(150_000);
    expect(r.todaysAllowancePaise).toBe(150_000);
    expect(r.remainingDays).toBe(30);
  });
  it('recomputes from what is left: yesterday overspend lowers today, remainder floors', () => {
    const r = computeDailyAllowance({ ...base, today: '2026-11-02', spending: [spend('2026-11-01', 250_000)] });
    expect(r.spentBeforeTodayPaise).toBe(250_000);
    expect(r.remainingDays).toBe(29);
    expect(r.todaysAllowancePaise).toBe(146_551); // 4,250,000 / 29 = 146,551.72 -> floor
  });
  it('does not subtract today’s spending from today’s own base (no double counting)', () => {
    const r = computeDailyAllowance({ ...base, today: '2026-11-02', spending: [spend('2026-11-02', 50_000), spend('2026-11-02', 30_000, 'provisional')] });
    expect(r.todaysAllowancePaise).toBe(Math.floor(4_500_000 / 29));
    const a = r.todaysAllowancePaise!;
    expect(r.remainingTodayConfirmedPaise).toBe(a - 50_000);
    expect(r.remainingTodayWithProvisionalPaise).toBe(a - 80_000);
  });
  it('keeps provisional and confirmed totals separate', () => {
    const r = computeDailyAllowance({ ...base, spending: [spend('2026-11-01', 50_000), spend('2026-11-01', 30_000, 'provisional')] });
    expect(r.spentTodayConfirmedPaise).toBe(50_000);
    expect(r.spentTodayProvisionalPaise).toBe(30_000);
  });
  it('ignores commitment payments (already in the fixed pool)', () => {
    const r = computeDailyAllowance({ ...base, spending: [spend('2026-11-01', 999_999, 'confirmed', true)] });
    expect(r.spentTodayConfirmedPaise).toBe(0);
  });
  it('treats refunds as negative spending', () => {
    const r = computeDailyAllowance({ ...base, today: '2026-11-02', spending: [spend('2026-11-01', 100_000), spend('2026-11-01', -40_000)] });
    expect(r.spentBeforeTodayPaise).toBe(60_000);
  });
  it('raises alert levels from confirmed spending', () => {
    const at = (n: number) => computeDailyAllowance({ ...base, today: '2026-11-02', spending: [spend('2026-11-01', 250_000), spend('2026-11-02', n)] });
    expect(at(110_000).alertConfirmed).toBe('75');
    expect(at(200_000).alertConfirmed).toBe('over');
    expect(at(10_000).alertConfirmed).toBe('none');
  });
  it('handles missing income without inventing numbers', () => {
    const r = computeDailyAllowance({ ...base, incomePaise: null });
    expect(r.status).toBe('missing_income');
    expect(r.todaysAllowancePaise).toBeNull();
  });
  it('handles negative and exhausted pools', () => {
    expect(computeDailyAllowance({ ...base, incomePaise: 5_000_000, fixedExpensesPaise: 6_000_000 }).status).toBe('no_flexible_funds');
    const ex = computeDailyAllowance({ ...base, today: '2026-11-10', spending: [spend('2026-11-05', 4_600_000)] });
    expect(ex.status).toBe('pool_exhausted');
    expect(ex.todaysAllowancePaise).toBe(0);
  });
  it('handles period boundaries', () => {
    expect(computeDailyAllowance({ ...base, today: '2026-12-01' }).status).toBe('period_ended');
    const early = computeDailyAllowance({ ...base, today: '2026-10-31' });
    expect(early.remainingDays).toBe(30);
    expect(early.todaysAllowancePaise).toBe(150_000);
  });
  it('applies carry-forward and unplanned bills to the pool', () => {
    expect(computeDailyAllowance({ ...base, carryForwardPaise: 500_000 }).plannedDailyAllowancePaise).toBe(166_666);
    expect(computeDailyAllowance({ ...base, unplannedBillsPaise: 300_000 }).flexiblePoolPaise).toBe(4_200_000);
  });
  it('computes month-end rollover by mode', () => {
    expect(carryForwardFor('none', 4_500_000, 3_000_000)).toBe(0);
    expect(carryForwardFor('surplus', 4_500_000, 3_000_000)).toBe(1_500_000);
    expect(carryForwardFor('surplus', 4_500_000, 5_000_000)).toBe(0);
    expect(carryForwardFor('all', 4_500_000, 5_000_000)).toBe(-500_000);
  });
});

describe('budget alerts', () => {
  it('classifies levels exactly at the boundaries', () => {
    expect(alertLevelFor(0, 0)).toBe('none');
    expect(alertLevelFor(49, 100)).toBe('none');
    expect(alertLevelFor(50, 100)).toBe('50');
    expect(alertLevelFor(75, 100)).toBe('75');
    expect(alertLevelFor(90, 100)).toBe('90');
    expect(alertLevelFor(100, 100)).toBe('100');
    expect(alertLevelFor(101, 100)).toBe('over');
    expect(alertLevelFor(1, 0)).toBe('over');
  });
  it('reports each crossed threshold once', () => {
    expect(thresholdsCrossed(40, 80, 100)).toEqual(['50', '75']);
    expect(thresholdsCrossed(80, 80, 100)).toEqual([]);
    expect(thresholdsCrossed(95, 120, 100)).toEqual(['100', 'over']);
    expect(thresholdsCrossed(10, 60, 100, [50, 100])).toEqual(['50']);
  });
  it('computes budget progress', () => {
    expect(budgetProgress(100_000, 25_000)).toEqual({ spentPaise: 25_000, remainingPaise: 75_000, percentUsedBp: 2500, level: 'none' });
  });
});
