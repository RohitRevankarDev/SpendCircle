import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { NextRequest } from 'next/server';
import { createSupabaseServerClient } from '../supabase/server';
import { getSupabaseEnv } from '../supabase/env';

export type ApiAuth = { supabase: SupabaseClient; user: User };

export async function requireApiUser(request: NextRequest): Promise<ApiAuth | Response> {
  const authorization = request.headers.get('authorization');
  let supabase: SupabaseClient;
  let user: User | null = null;

  if (authorization !== null) {
    const match = /^Bearer\s+(.+)$/i.exec(authorization);
    if (!match) return apiError(401, 'unauthenticated', 'Use a valid Bearer access token.');
    let url: string;
    let key: string;
    try { ({ url, key } = getSupabaseEnv()); }
    catch { return apiError(503, 'internal', 'Supabase is not configured on this server.'); }
    const token = match[1];
    supabase = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await supabase.auth.getUser(token);
    if (error) return apiError(401, 'unauthenticated', 'The access token is invalid or expired.');
    user = data.user;
  } else {
    try { supabase = await createSupabaseServerClient(); }
    catch { return apiError(503, 'internal', 'Supabase is not configured on this server.'); }
    const { data, error } = await supabase.auth.getUser();
    if (error) return apiError(401, 'unauthenticated', 'Sign in to continue.');
    user = data.user;
  }

  if (!user) return apiError(401, 'unauthenticated', 'Sign in to continue.');
  return { supabase, user };
}

export function isApiError(value: ApiAuth | Response): value is Response {
  return value instanceof Response;
}

export function apiError(
  status: number,
  code: 'unauthenticated' | 'forbidden' | 'not_found' | 'validation_failed' | 'conflict' | 'rate_limited' | 'internal',
  message: string,
  details?: unknown,
) {
  return apiJson({ error: { code, message, ...(details === undefined ? {} : { details }) } }, { status });
}

export function apiJson(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('Cache-Control', 'private, no-store');
  return Response.json(body, { ...init, headers });
}

export function validationError(issues: unknown) {
  return apiError(400, 'validation_failed', 'The request did not match this endpoint’s schema.', issues);
}

export function supabaseFailure(error: { code?: string; message?: string } | null): Response | null {
  if (!error) return null;
  if (error.code === '23505') return apiError(409, 'conflict', 'This item conflicts with an existing record.');
  if (error.code === '23503' || error.code === '42501') return apiError(400, 'validation_failed', 'A referenced record is unavailable.');
  return apiError(500, 'internal', 'The request could not be completed.');
}

export function isAuthorized(auth: ApiAuth | Response): auth is ApiAuth {
  return !isApiError(auth);
}
