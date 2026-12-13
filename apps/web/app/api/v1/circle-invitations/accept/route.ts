import { acceptCircleInvitation } from '@spendcircle/api-contracts';
import { apiJson, isApiError, requireApiUser, supabaseFailure, validationError } from '../../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  let body: unknown;
  try { body = await request.json(); } catch { return validationError('Invalid JSON body.'); }
  const parsed = acceptCircleInvitation.safeParse(body);
  if (!parsed.success) return validationError(parsed.error.flatten());
  const { data, error } = await auth.supabase.rpc('accept_circle_invitation', { p_token: parsed.data.token });
  const failure = supabaseFailure(error);
  if (failure) return failure;
  return apiJson({ circleId: data });
}
