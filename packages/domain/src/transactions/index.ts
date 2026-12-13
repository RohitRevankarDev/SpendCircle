import { assertPaise, addPaise, type Paise } from '../money/index.ts';
import { isIsoDate, type IsoDate } from '../calendar/index.ts';

export type TransactionType = 'income' | 'expense' | 'transfer' | 'refund' | 'adjustment';
export type Verification = 'provisional' | 'confirmed';

export interface LedgerTransaction {
  id: string;
  type: TransactionType;
  /** Always positive. Direction comes from `type` (and `direction` for adjustments). */
  amountPaise: Paise;
  /** Account affected. For transfers this is the SOURCE account. */
  accountId: string;
  /** Transfers only: destination account. */
  toAccountId?: string | null;
  /** Adjustments only. */
  direction?: 'in' | 'out' | null;
  verification: Verification;
  occurredOn: IsoDate;
  refundOfId?: string | null;
  /** Expense that pays a planned commitment/bill (already budgeted in the fixed pool). */
  isCommitment?: boolean;
  /** Reversed records are kept for audit but never affect balances or spending. */
  reversed?: boolean;
}

/** Structural validation. Same-owner checks for accounts are enforced by the DB (composite FKs) and API. */
export function validateTransaction(tx: LedgerTransaction): string[] {
  const errors: string[] = [];
  if (!Number.isSafeInteger(tx.amountPaise) || tx.amountPaise <= 0) {
    errors.push('amount must be a positive whole number of paise');
  }
  if (!isIsoDate(tx.occurredOn)) errors.push('occurredOn must be a valid YYYY-MM-DD date');

  if (tx.type === 'transfer') {
    if (!tx.toAccountId) errors.push('transfer requires a destination account');
    else if (tx.toAccountId === tx.accountId) errors.push('transfer accounts must be different');
  } else if (tx.toAccountId) {
    errors.push('only transfers may have a destination account');
  }

  if (tx.type === 'adjustment') {
    if (tx.direction !== 'in' && tx.direction !== 'out') errors.push('adjustment requires direction in/out');
  } else if (tx.direction) {
    errors.push('only adjustments may have a direction');
  }

  if (tx.refundOfId && tx.type !== 'refund') errors.push('only refunds may reference an original expense');
  return errors;
}

/**
 * Refund business rules:
 *  - the original must be an un-reversed expense
 *  - total refunded (excluding this refund) + this refund must not exceed the original amount
 */
export function validateRefund(
  refund: Pick<LedgerTransaction, 'amountPaise'>,
  original: Pick<LedgerTransaction, 'type' | 'amountPaise' | 'reversed'>,
  otherRefundAmounts: readonly Paise[],
): string[] {
  const errors: string[] = [];
  if (original.type !== 'expense') errors.push('a refund must reference an expense');
  if (original.reversed) errors.push('cannot refund a reversed expense');
  const already = otherRefundAmounts.reduce<Paise>((a, v) => addPaise(a, v), 0);
  if (already + refund.amountPaise > original.amountPaise) {
    errors.push('total refunds would exceed the original expense amount');
  }
  return errors;
}

/** Signed effect of one transaction on one account's balance. */
export function balanceImpact(tx: LedgerTransaction, accountId: string): Paise {
  assertPaise(tx.amountPaise);
  switch (tx.type) {
    case 'income':
    case 'refund':
      return tx.accountId === accountId ? tx.amountPaise : 0;
    case 'expense':
      return tx.accountId === accountId ? -tx.amountPaise : 0;
    case 'adjustment':
      if (tx.accountId !== accountId) return 0;
      return tx.direction === 'in' ? tx.amountPaise : -tx.amountPaise;
    case 'transfer':
      if (tx.accountId === accountId) return -tx.amountPaise;
      if (tx.toAccountId === accountId) return tx.amountPaise;
      return 0;
  }
}

export interface BalanceOptions {
  /** Default false: "how much money do I have" counts only confirmed records. */
  includeProvisional?: boolean;
}

/** Each transaction is applied exactly once per affected account, so nothing is double-counted. */
export function computeAccountBalances(
  openingBalances: Readonly<Record<string, Paise>>,
  txs: readonly LedgerTransaction[],
  opts: BalanceOptions = {},
): Record<string, Paise> {
  const out: Record<string, Paise> = { ...openingBalances };
  for (const tx of txs) {
    if (tx.reversed) continue;
    if (tx.verification === 'provisional' && !opts.includeProvisional) continue;
    for (const id of new Set([tx.accountId, tx.toAccountId ?? tx.accountId])) {
      if (!(id in out)) continue;
      out[id] = addPaise(out[id] as Paise, balanceImpact(tx, id));
    }
  }
  return out;
}

export interface SpendEntry {
  date: IsoDate;
  /** Positive = spending, negative = money back (refund). */
  netPaise: Paise;
  verification: Verification;
  isCommitment?: boolean;
}

/**
 * Spending view of the ledger. Only expenses (+) and refunds (-) count.
 * Transfers, income and adjustments are NOT spending.
 */
export function toSpendEntries(txs: readonly LedgerTransaction[]): SpendEntry[] {
  const out: SpendEntry[] = [];
  for (const tx of txs) {
    if (tx.reversed) continue;
    if (tx.type === 'expense') {
      out.push({ date: tx.occurredOn, netPaise: tx.amountPaise, verification: tx.verification, isCommitment: tx.isCommitment });
    } else if (tx.type === 'refund') {
      out.push({ date: tx.occurredOn, netPaise: -tx.amountPaise, verification: tx.verification, isCommitment: tx.isCommitment });
    }
  }
  return out;
}
