# Transaction engine

Implemented in `packages/domain` (pure TypeScript, no Next.js/Supabase imports). Tested.

## Money
Integer paise (`number`, safe-integer checked). `parseRupees` rejects more than 2 decimals rather than rounding.
`allocate` uses largest-remainder (BigInt internally), so splits always sum exactly; leftover paise go to the lowest index.
`divideRoundHalfUp` rounds half away from zero; `floorDiv` floors. These are the only rounding rules in the product.

## Transaction types
| type | balance effect | counts as spending? |
|---|---|---|
| income | +amount on account | no |
| expense | -amount on account | yes (+) |
| refund | +amount on account | yes (negative spend) |
| transfer | -amount on source, +amount on destination | **no** |
| adjustment | +/- by `direction` | no |

Transfers are one row with `account_id` (source) and `to_account_id`. Reversed rows are kept for audit and ignored everywhere.
Balances count **confirmed** records only by default; provisional is reported separately.

## Refunds
Must reference a live expense; cumulative refunds may not exceed the original. Enforced in domain (`validateRefund`) and in DB (trigger `enforce_refund_rules`).

## Observations vs transactions
A notification becomes an *observation* (normalized fields, no raw text). It may link to a canonical transaction.
`scoreMatch` is gated on equal amount and direction, then adds evidence: reference (70), merchant exact/partial (20/10),
time proximity (15/8/3), same account (10). Reference or account conflicts, or >48h apart, score 0.
≥80 auto-match, 40-79 needs review, <40 no match. Amount + time alone can never reach 40. Near-tied candidates (<10 points apart) are forced to review.

## Not yet implemented
The persistence pipeline (receive → validate → persist → budget update), CSV import, and the ingestion route.
