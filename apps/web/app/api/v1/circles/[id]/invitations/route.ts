import { createHash, randomBytes } from 'node:crypto';
import { inviteToCircle } from '@spendcircle/api-contracts';
import { apiJson, isApiError, requireApiUser, supabaseFailure, validationError } from '../../../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { id: circleId } = await context.params;
  let body: unknown;
  try { body = await request.json(); } catch { return validationError('Invalid JSON body.'); }
  const parsed = inviteToCircle.safeParse(body);
  if (!parsed.success) return validationError(parsed.error.flatten());
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const { data, error } = await auth.supabase.from('circle_invitations').insert({
    circle_id: circleId,
    invited_by: auth.user.id,
    invitee_email: parsed.data.email,
    token_hash: tokenHash,
  }).select('id,expires_at').single();
  const failure = supabaseFailure(error);
  if (failure) return failure;
  if (!data) return validationError('Could not create the invitation.');
  return apiJson({ invitationId: data.id, expiresAt: data.expires_at, inviteUrl: new URL(`/circles/join?token=${encodeURIComponent(token)}`, request.nextUrl.origin).toString() }, { status: 201 });
}
