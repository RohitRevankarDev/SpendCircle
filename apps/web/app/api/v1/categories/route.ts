import { apiJson, isApiError, requireApiUser, supabaseFailure } from '../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { data, error } = await auth.supabase.from('categories').select('id,slug,name,kind').order('name');
  const failure = supabaseFailure(error);
  if (failure) return failure;
  return apiJson({ categories: data ?? [] });
}
