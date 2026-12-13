import { createCircle } from '@spendcircle/api-contracts';
import { apiJson, isApiError, requireApiUser, supabaseFailure, validationError } from '../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { data, error } = await auth.supabase.from('circles')
    .select('id,name,owner_id,created_at,circle_members(user_id,role,joined_at)')
    .order('created_at', { ascending: false });
  const failure = supabaseFailure(error);
  if (failure) return failure;
  return apiJson({ circles: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  let body: unknown;
  try { body = await request.json(); } catch { return validationError('Invalid JSON body.'); }
  const parsed = createCircle.safeParse(body);
  if (!parsed.success) return validationError(parsed.error.flatten());
  const { data, error } = await auth.supabase.from('circles')
    .insert({ owner_id: auth.user.id, name: parsed.data.name })
    .select('id,name,owner_id,created_at').single();
  const failure = supabaseFailure(error);
  if (failure) return failure;
  return apiJson({ circle: data }, { status: 201 });
}
