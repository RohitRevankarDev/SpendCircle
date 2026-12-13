import { updateProfile } from '@spendcircle/api-contracts';
import { apiJson, isApiError, requireApiUser, supabaseFailure, validationError } from '../../../../lib/api/auth';
import type { NextRequest } from 'next/server';
import { safeWrite } from '../../../../lib/supabase/safe-write';

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const [{ data: profile, error }, { data: accounts, error: accountsError }] = await Promise.all([
    auth.supabase.from('profiles').select('id,display_name,avatar_url,timezone,currency,onboarding_completed_at,monthly_income_paise,fixed_expenses_paise,savings_allocation_paise,other_commitments_paise').eq('id', auth.user.id).maybeSingle(),
    auth.supabase.from('accounts').select('id,name,type,institution,last4,opening_balance_paise,is_archived,created_at').eq('user_id', auth.user.id).order('created_at'),
  ]);
  const failure = supabaseFailure(error ?? accountsError);
  if (failure) return failure;
  return apiJson({
    user: { id: auth.user.id, email: auth.user.email ?? null, name: profile?.display_name ?? null, avatarUrl: profile?.avatar_url ?? null },
    profile,
    accounts: accounts ?? [],
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  let body: unknown;
  try { body = await request.json(); } catch { return validationError('Invalid JSON body.'); }
  const parsed = updateProfile.safeParse(body);
  if (!parsed.success) return validationError(parsed.error.flatten());
  const value = parsed.data;
  const updates = {
    ...(value.displayName === undefined ? {} : { display_name: value.displayName }),
    ...(value.monthlyIncomePaise === undefined ? {} : { monthly_income_paise: value.monthlyIncomePaise }),
    ...(value.fixedExpensesPaise === undefined ? {} : { fixed_expenses_paise: value.fixedExpensesPaise }),
    ...(value.savingsAllocationPaise === undefined ? {} : { savings_allocation_paise: value.savingsAllocationPaise }),
    ...(value.otherCommitmentsPaise === undefined ? {} : { other_commitments_paise: value.otherCommitmentsPaise }),
  };
  const { data, error } = await safeWrite(
    (payload) => auth.supabase.from('profiles').update(payload).eq('id', auth.user.id)
      .select('id,display_name,avatar_url,timezone,currency,onboarding_completed_at,monthly_income_paise,fixed_expenses_paise,savings_allocation_paise,other_commitments_paise').single(),
    updates,
  );
  const failure = supabaseFailure(error);
  if (failure) return failure;
  return apiJson({ profile: data });
}
