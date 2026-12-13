import { createSettlement } from '@spendcircle/api-contracts';
import { apiJson, isApiError, requireApiUser, supabaseFailure, validationError } from '../../../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { id: circleId } = await context.params;
  let body: unknown;
  try { body = await request.json(); } catch { return validationError('Invalid JSON body.'); }
  const parsed = createSettlement.safeParse(body);
  if (!parsed.success) return validationError(parsed.error.flatten());
  const value = parsed.data;
  const { data: members, error: membersError } = await auth.supabase.from('circle_members')
    .select('user_id').eq('circle_id', circleId);
  const membersFailure = supabaseFailure(membersError);
  if (membersFailure) return membersFailure;
  const memberIds = new Set((members ?? []).map((member) => member.user_id));
  if (!memberIds.has(value.fromUser) || !memberIds.has(value.toUser)) {
    return validationError('Both people must belong to this circle.');
  }
  const { data, error } = await auth.supabase.from('settlements').insert({
    circle_id: circleId,
    from_user: value.fromUser,
    to_user: value.toUser,
    amount_paise: value.amountPaise,
    settled_on: value.settledOn,
    note: value.note ?? null,
    created_by: auth.user.id,
  }).select('id,circle_id,from_user,to_user,amount_paise,settled_on,note,created_at').single();
  const failure = supabaseFailure(error);
  if (failure) return failure;
  return apiJson({ settlement: data }, { status: 201 });
}
