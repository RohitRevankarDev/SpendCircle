import { createBudget } from '@spendcircle/api-contracts';
import { apiJson, isApiError, requireApiUser, supabaseFailure, validationError } from '../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { data, error } = await auth.supabase.from('budgets')
    .select('id,name,period_type,category_id,limit_paise,is_active,created_at,budget_alerts(threshold_percent,is_enabled)')
    .eq('user_id', auth.user.id).order('created_at', { ascending: false });
  const failure = supabaseFailure(error);
  if (failure) return failure;
  return apiJson({ budgets: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  let body: unknown;
  try { body = await request.json(); } catch { return validationError('Invalid JSON body.'); }
  const parsed = createBudget.safeParse(body);
  if (!parsed.success) return validationError(parsed.error.flatten());
  const value = parsed.data;
  const { data, error } = await auth.supabase.rpc('create_budget_with_alerts', {
    p_name: value.name,
    p_period_type: value.periodType,
    p_category_id: value.categoryId ?? null,
    p_limit_paise: value.limitPaise,
    p_thresholds: value.alertThresholds,
  });
  const failure = supabaseFailure(error);
  if (failure) return failure;
  return apiJson({ budgetId: data }, { status: 201 });
}
