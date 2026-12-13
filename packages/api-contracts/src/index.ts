import { z } from 'zod';

/** Money crosses the API only as integer paise. Floats and rupee strings are rejected. */
export const paise = z.number().int().safe();
export const positivePaise = paise.positive();
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');
export const uuid = z.string().uuid();

export const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(200).optional(),
});

/** Consistent error envelope for every /api/v1 route. */
export const apiError = z.object({
  error: z.object({
    code: z.enum(['unauthenticated', 'forbidden', 'not_found', 'validation_failed', 'conflict', 'rate_limited', 'internal']),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof apiError>;

// NOTE: no user_id field exists anywhere below. Identity always comes from verified auth.

export const createAccount = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.enum(['bank', 'cash', 'wallet', 'credit_card', 'investment', 'other']),
  institution: z.string().max(80).optional(),
  last4: z.string().regex(/^\d{4}$/).optional(),
  openingBalancePaise: paise.default(0),
});
export const updateAccount = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  institution: z.string().max(80).nullable().optional(),
  last4: z.string().regex(/^\d{4}$/).nullable().optional(),
  isArchived: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'provide at least one account field' });

export const completeOnboarding = z.object({
  monthlyIncomePaise: paise.nonnegative(),
  fixedExpensesPaise: paise.nonnegative(),
  savingsAllocationPaise: paise.nonnegative(),
  otherCommitmentsPaise: paise.nonnegative(),
  accountName: z.string().trim().min(1).max(80),
  accountType: z.enum(['bank', 'cash', 'wallet', 'credit_card', 'investment', 'other']),
  openingBalancePaise: paise.nonnegative().default(0),
});

export const updateProfile = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  monthlyIncomePaise: paise.nonnegative().optional(),
  fixedExpensesPaise: paise.nonnegative().optional(),
  savingsAllocationPaise: paise.nonnegative().optional(),
  otherCommitmentsPaise: paise.nonnegative().optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'provide at least one profile field' });

const txCommon = {
  amountPaise: positivePaise,
  accountId: uuid,
  occurredAt: z.string().datetime({ offset: true }).optional(),
  categoryId: uuid.nullish(),
  merchant: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
  verification: z.enum(['provisional', 'confirmed']).default('confirmed'),
};

export const createTransaction = z
  .discriminatedUnion('type', [
    z.object({ ...txCommon, type: z.literal('income') }),
    z.object({ ...txCommon, type: z.literal('expense'), isCommitment: z.boolean().default(false) }),
    z.object({ ...txCommon, type: z.literal('refund'), refundOfId: uuid.optional() }),
    z.object({ ...txCommon, type: z.literal('adjustment'), direction: z.enum(['in', 'out']) }),
    z.object({ ...txCommon, type: z.literal('transfer'), toAccountId: uuid }),
  ])
  .superRefine((v, ctx) => {
    if (v.type === 'transfer' && v.toAccountId === v.accountId) {
      ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'must differ from source account' });
    }
  });
export type CreateTransaction = z.infer<typeof createTransaction>;

export const listTransactions = pagination.extend({
  q: z.string().max(100).optional(),
  accountId: uuid.optional(),
  categoryId: uuid.optional(),
  type: z.enum(['income', 'expense', 'transfer', 'refund', 'adjustment']).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});

export const createBudget = z.object({
  name: z.string().trim().min(1).max(80),
  periodType: z.enum(['weekly', 'monthly']),
  categoryId: uuid.nullish(),
  limitPaise: positivePaise,
  alertThresholds: z.array(z.union([z.literal(50), z.literal(75), z.literal(90), z.literal(100)])).default([50, 75, 90, 100]),
});

export const createCircle = z.object({ name: z.string().trim().min(1).max(80) });
export const inviteToCircle = z.object({ email: z.string().email().toLowerCase() });
export const acceptCircleInvitation = z.object({ token: z.string().min(32).max(128) });

export const createSharedExpense = z
  .object({
    paidBy: uuid,
    amountPaise: positivePaise,
    description: z.string().trim().min(1).max(120),
    expenseDate: isoDate,
    split: z.discriminatedUnion('method', [
      z.object({ method: z.literal('equal'), memberIds: z.array(uuid).min(1) }),
      z.object({ method: z.literal('custom'), shares: z.array(z.object({ userId: uuid, amountPaise: paise.nonnegative() })).min(1) }),
    ]),
  })
  .superRefine((v, ctx) => {
    if (v.split.method === 'custom') {
      const sum = v.split.shares.reduce((a, s) => a + BigInt(s.amountPaise), 0n);
      if (sum !== BigInt(v.amountPaise)) ctx.addIssue({ code: 'custom', path: ['split', 'shares'], message: 'shares must sum to amountPaise' });
    }
  });

export const createSettlement = z.object({
  fromUser: uuid,
  toUser: uuid,
  amountPaise: positivePaise,
  settledOn: isoDate,
  note: z.string().max(300).optional(),
}).refine((v) => v.fromUser !== v.toUser, { message: 'from and to must differ', path: ['toUser'] });

/**
 * POST /api/v1/ingest/notification
 * Auth: `Authorization: Bearer <ingestion token>` (separate from user JWTs).
 * `text` is parsed in memory and discarded; it is never persisted.
 */
export const ingestNotification = z.object({
  source: z.enum(['notification_macrodroid', 'notification_android']),
  app: z.string().max(100).optional(),
  text: z.string().min(1).max(1000),
  postedAt: z.number().int().positive().optional(), // epoch ms from the device
});
export type IngestNotification = z.infer<typeof ingestNotification>;
