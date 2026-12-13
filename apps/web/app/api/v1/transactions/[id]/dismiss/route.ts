import { apiJson, isApiError, requireApiUser, supabaseFailure } from '../../../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { id } = await context.params;
  const { data, error } = await auth.supabase.from('transactions').update({ reversed_at: new Date().toISOString() })
    .eq('id', id).eq('user_id', auth.user.id).eq('verification', 'provisional')
    .is('reversed_at', null).select('id,reversed_at').maybeSingle();
  const failure = supabaseFailure(error);
  if (failure) return failure;
  if (!data) return apiJson({ error: { code: 'not_found', message: 'No pending transaction was found.' } }, { status: 404 });
  return apiJson({ transaction: data });
}
