import type { Paise } from '../money/index.ts';

export type AlertLevel = 'none' | '50' | '75' | '90' | '100' | 'over';
export const ALERT_THRESHOLDS = [50, 75, 90, 100] as const;

/** Exact (BigInt) comparison so large amounts never suffer float error. */
export function alertLevelFor(spent: Paise, limit: Paise): AlertLevel {
  if (spent <= 0) return 'none';
  if (limit <= 0) return 'over';
  const s = BigInt(spent);
  const l = BigInt(limit);
  if (s > l) return 'over';
  for (const t of [100, 90, 75, 50]) {
    if (s * 100n >= l * BigInt(t)) return String(t) as AlertLevel;
  }
  return 'none';
}

/** Percent used in basis points (10000 = 100%). Null when there is no limit to compare to. */
export function percentUsedBp(spent: Paise, limit: Paise): number | null {
  if (limit <= 0) return null;
  return Number((BigInt(Math.max(spent, 0)) * 10000n) / BigInt(limit));
}

export interface BudgetProgress {
  spentPaise: Paise;
  remainingPaise: Paise; // negative when over
  percentUsedBp: number | null;
  level: AlertLevel;
}

export function budgetProgress(limitPaise: Paise, spentPaise: Paise): BudgetProgress {
  return {
    spentPaise,
    remainingPaise: limitPaise - spentPaise,
    percentUsedBp: percentUsedBp(spentPaise, limitPaise),
    level: alertLevelFor(spentPaise, limitPaise),
  };
}

/** Alert levels newly crossed when spending moves prev -> next, so each alert fires once. */
export function thresholdsCrossed(
  prevSpent: Paise,
  nextSpent: Paise,
  limit: Paise,
  thresholds: readonly number[] = ALERT_THRESHOLDS,
): AlertLevel[] {
  if (limit <= 0 || nextSpent <= prevSpent) return [];
  const p = BigInt(Math.max(prevSpent, 0));
  const n = BigInt(nextSpent);
  const l = BigInt(limit);
  const out: AlertLevel[] = [];
  for (const t of [...thresholds].sort((a, b) => a - b)) {
    const bar = l * BigInt(t);
    if (p * 100n < bar && n * 100n >= bar) out.push(String(t) as AlertLevel);
  }
  if (p <= l && n > l) out.push('over');
  return out;
}
