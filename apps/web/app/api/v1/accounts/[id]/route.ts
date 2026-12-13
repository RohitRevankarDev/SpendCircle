import { updateAccount } from '@spendcircle/api-contracts';
import { apiJson, isApiError, requireApiUser, supabaseFailure, validationError } from '../../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { id } = await context.params;
  let body: unknown;
  try { body = await request.json(); } catch { return validationError('Invalid JSON body.'); }
  const parsed = updateAccount.safeParse(body);
  if (!parsed.success) return validationError(parsed.error.flatten());
  const value = parsed.data;
  const updates = {
    ...(value.name === undefined ? {} : { name: value.name }),
    ...(value.institution === undefined ? {} : { institution: value.institution }),
    ...(value.last4 === undefined ? {} : { last4: value.last4 }),
    ...(value.isArchived === undefined ? {} : { is_archived: value.isArchived }),
  };
  const { data, error } = await auth.supabase.from('accounts').update(updates)
    .eq('id', id).eq('user_id', auth.user.id)
    .select('id,name,type,institution,last4,opening_balance_paise,is_archived,created_at').maybeSingle();
  const failure = supabaseFailure(error);
  if (failure) return failure;
  if (!data) return apiJson({ error: { code: 'not_found', message: 'The account was not found.' } }, { status: 404 });
  return apiJson({ account: data });
}
