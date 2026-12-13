# Daily Money Reality Check

`computeDailyAllowance` in `packages/domain/src/daily-allowance`.

```
pool             = income + carryForward - fixed - savings - otherCommitments - unplannedBills
plannedDaily     = floor(pool / totalDaysInPeriod)
spentBeforeToday = net flexible spending on days before today (confirmed + provisional)
todaysAllowance  = floor((pool - spentBeforeToday) / remainingDaysIncludingToday)
```

Worked example (tested): ₹1,00,000 − ₹25,000 − ₹20,000 − ₹10,000 = ₹45,000 pool; 30 days → ₹1,500/day.
Spend ₹2,500 on day 1 → day 2 allowance = ₹42,500 / 29 = ₹1,465.51 (floored to the paisa).

## Rules and decisions
- **No double counting.** Today's spending is compared against today's allowance but never subtracted from the base it is computed from. Tomorrow it becomes part of `spentBeforeToday`.
- **Commitments.** Expenses flagged `isCommitment` are excluded; they are already inside fixed/other commitments. `unplannedBills` is for bills *not* in fixed expenses.
- **Provisional.** Past days count provisional spending (conservative). Today shows confirmed and provisional separately; alerts are reported for both.
- **Refunds** are negative spending. **Transfers, income, adjustments** never appear.
- **Statuses:** `missing_income` (no numbers invented), `no_flexible_funds` (pool ≤ 0), `pool_exhausted`, `period_ended`, `ok`. Irregular income: supply a conservative expected figure, or only the income actually received.
- **Rollover:** `carryForwardFor('none' | 'surplus' | 'all')`. `all` can carry a deficit (negative).
- **Timezone:** dates are local `YYYY-MM-DD`; `isoDateInZone` converts an instant using Asia/Kolkata by default. Salary-cycle months via `monthPeriod(date, startDay 1-28)`.
- **Alerts:** none / 50 / 75 / 90 / 100 / over, using exact BigInt comparison.
- Copy must stay supportive and non-judgmental ("over today's plan", never "overspent!").
