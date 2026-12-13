import { createSharedExpense } from '@spendcircle/api-contracts';
import { allocate } from '@spendcircle/domain';
import { apiJson, isApiError, requireApiUser, supabaseFailure, validationError } from '../../../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { id: circleId } = await context.params;
  let body: unknown;
  try { body = await request.json(); } catch { return validationError('Invalid JSON body.'); }
  const parsed = createSharedExpense.safeParse(body);
  if (!parsed.success) return validationError(parsed.error.flatten());
  const value = parsed.data;
  const { data: members, error: membersError } = await auth.supabase.from('circle_members')
    .select('user_id').eq('circle_id', circleId);
  const membersFailure = supabaseFailure(membersError);
  if (membersFailure) return membersFailure;
  const memberIds = new Set((members ?? []).map((member) => member.user_id));
  if (!memberIds.has(value.paidBy)) return validationError('The payer must belong to this circle.');

  let shares: Array<{ user_id: string; amount_paise: number }>;
  if (value.split.method === 'equal') {
    const ids = [...new Set(value.split.memberIds)];
    if (ids.length !== value.split.memberIds.length || ids.some((memberId) => !memberIds.has(memberId))) {
      return validationError('Each split participant must be a unique member of this circle.');
    }
    const amounts = allocate(value.amountPaise, ids.map(() => 1));
    shares = ids.map((user_id, index) => ({ user_id, amount_paise: amounts[index] }));
  } else {
    const ids = value.split.shares.map((share) => share.userId);
    if (new Set(ids).size !== ids.length || ids.some((memberId) => !memberIds.has(memberId))) {
      return validationError('Each split participant must be a unique member of this circle.');
    }
    shares = value.split.shares.map((share) => ({ user_id: share.userId, amount_paise: share.amountPaise }));
  }

  const { data, error } = await auth.supabase.rpc('create_shared_expense', {
    p_circle: circleId,
    p_paid_by: value.paidBy,
    p_amount: value.amountPaise,
    p_description: value.description,
    p_date: value.expenseDate,
    p_method: value.split.method,
    p_splits: shares,
  });
  const failure = supabaseFailure(error);
  if (failure) return failure;
  return apiJson({ expenseId: data }, { status: 201 });
}
