import { assertPaise, floorDiv, type Paise } from '../money/index.ts';
import { daysBetween, isIsoDate, type IsoDate } from '../calendar/index.ts';
import { alertLevelFor, percentUsedBp, type AlertLevel } from '../budgets/index.ts';
import type { SpendEntry } from '../transactions/index.ts';

/**
 * Daily Money Reality Check.
 *
 *   pool            = income + carryForward - fixed - savings - otherCommitments - unplannedBills
 *   plannedDaily    = floor(pool / totalDaysInPeriod)                 (what day 1 looked like)
 *   spentBeforeToday = net flexible spending on days before today     (confirmed + provisional)
 *   todaysAllowance = floor((pool - spentBeforeToday) / remainingDaysIncludingToday)
 *
 * Today's own spending is shown AGAINST today's allowance but never subtracted from the
 * base it is computed from, so nothing is counted twice. Overspending yesterday lowers
 * today's allowance; underspending raises it. Remainders (<1 paisa per day) roll forward
 * automatically because the allowance is recomputed every day.
 *
 * Commitment payments (entries with isCommitment) are excluded: they are already inside
 * fixedExpenses/otherCommitments. Transfers/income/adjustments never appear as spend entries.
 */
export interface DailyAllowanceInput {
  today: IsoDate;
  periodStart: IsoDate;
  periodEnd: IsoDate; // inclusive
  /** null = user has not told us their income. */
  incomePaise: Paise | null;
  fixedExpensesPaise: Paise;
  savingsPaise: Paise;
  otherCommitmentsPaise: Paise;
  /** Bills due this period that are NOT already part of fixedExpenses. */
  unplannedBillsPaise?: Paise;
  /** Signed: positive surplus carried in, negative deficit carried in. */
  carryForwardPaise?: Paise;
  spending: readonly SpendEntry[];
}

export type AllowanceStatus =
  | 'ok'
  | 'missing_income'
  | 'no_flexible_funds'
  | 'pool_exhausted'
  | 'period_ended';

export interface DailyAllowanceResult {
  status: AllowanceStatus;
  flexiblePoolPaise: Paise | null;
  plannedDailyAllowancePaise: Paise | null;
  todaysAllowancePaise: Paise | null;
  remainingDays: number;
  spentBeforeTodayPaise: Paise;
  spentTodayConfirmedPaise: Paise;
  spentTodayProvisionalPaise: Paise;
  remainingTodayConfirmedPaise: Paise | null;
  remainingTodayWithProvisionalPaise: Paise | null;
  usedBpWithProvisional: number | null;
  alertConfirmed: AlertLevel;
  alertWithProvisional: AlertLevel;
}

const sum = (xs: readonly SpendEntry[]): Paise => xs.reduce((a, e) => a + e.netPaise, 0);

export function computeDailyAllowance(input: DailyAllowanceInput): DailyAllowanceResult {
  const { today, periodStart: start, periodEnd: end } = input;
  for (const d of [today, start, end]) {
    if (!isIsoDate(d)) throw new RangeError(`Invalid ISO date: ${d}`);
  }
  if (end < start) throw new RangeError('periodEnd must not be before periodStart');
  const bills = input.unplannedBillsPaise ?? 0;
  const carry = input.carryForwardPaise ?? 0;
  for (const [k, v] of [['fixed', input.fixedExpensesPaise], ['savings', input.savingsPaise], ['other', input.otherCommitmentsPaise], ['bills', bills]] as const) {
    assertPaise(v, k);
    if (v < 0) throw new RangeError(`${k} must not be negative`);
  }
  assertPaise(carry, 'carryForward');
  if (input.incomePaise !== null) {
    assertPaise(input.incomePaise, 'income');
    if (input.incomePaise < 0) throw new RangeError('income must not be negative');
  }

  const totalDays = daysBetween(start, end) + 1;
  const effectiveToday = today < start ? start : today;
  const remainingDays = today > end ? 0 : daysBetween(effectiveToday, end) + 1;

  const flexible = input.spending.filter((e) => !e.isCommitment && e.date >= start && e.date <= end);
  const todays = flexible.filter((e) => e.date === today);
  const spentTodayConfirmed = sum(todays.filter((e) => e.verification === 'confirmed'));
  const spentTodayProvisional = sum(todays.filter((e) => e.verification === 'provisional'));
  const spentBefore = sum(flexible.filter((e) => e.date < today));

  const base = {
    remainingDays,
    spentBeforeTodayPaise: spentBefore,
    spentTodayConfirmedPaise: spentTodayConfirmed,
    spentTodayProvisionalPaise: spentTodayProvisional,
  };

  if (input.incomePaise === null) {
    return {
      ...base,
      status: 'missing_income',
      flexiblePoolPaise: null,
      plannedDailyAllowancePaise: null,
      todaysAllowancePaise: null,
      remainingTodayConfirmedPaise: null,
      remainingTodayWithProvisionalPaise: null,
      usedBpWithProvisional: null,
      alertConfirmed: 'none',
      alertWithProvisional: 'none',
    };
  }

  const pool = input.incomePaise + carry - input.fixedExpensesPaise - input.savingsPaise - input.otherCommitmentsPaise - bills;
  const remainingPool = pool - spentBefore;

  let status: AllowanceStatus = 'ok';
  if (today > end) status = 'period_ended';
  else if (pool <= 0) status = 'no_flexible_funds';
  else if (remainingPool <= 0) status = 'pool_exhausted';

  const allowance = status === 'ok' ? floorDiv(remainingPool, remainingDays) : 0;
  const withProv = spentTodayConfirmed + spentTodayProvisional;

  return {
    ...base,
    status,
    flexiblePoolPaise: pool,
    plannedDailyAllowancePaise: pool > 0 ? floorDiv(pool, totalDays) : 0,
    todaysAllowancePaise: allowance,
    remainingTodayConfirmedPaise: allowance - spentTodayConfirmed,
    remainingTodayWithProvisionalPaise: allowance - withProv,
    usedBpWithProvisional: percentUsedBp(withProv, allowance),
    alertConfirmed: alertLevelFor(spentTodayConfirmed, allowance),
    alertWithProvisional: alertLevelFor(withProv, allowance),
  };
}

/** Month-end rollover: how much of this period's pool to carry into the next. */
export function carryForwardFor(mode: 'none' | 'surplus' | 'all', poolPaise: Paise, spentPaise: Paise): Paise {
  if (mode === 'none') return 0;
  const left = poolPaise - spentPaise;
  return mode === 'surplus' ? Math.max(0, left) : left;
}
