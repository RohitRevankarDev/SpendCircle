import { completeOnboarding } from '@spendcircle/api-contracts';
import { apiJson, isApiError, requireApiUser, validationError } from '../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

function logDatabaseError(operation: string, error: { message: string; code?: string; details?: string | null }) {
  console.error(`[onboarding] ${operation} failed`, {
    message: error.message,
    code: error.code ?? null,
    details: error.details ?? null,
  });
  return apiJson({ error: error.message }, { status: 500 });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return validationError('Invalid JSON body.');
  }

  const parsed = completeOnboarding.safeParse(body);
  if (!parsed.success) return validationError(parsed.error.flatten());
  const value = parsed.data;

  try {
    const { error: profileError } = await auth.supabase.from('profiles').upsert({
      id: auth.user.id,
      monthly_income_paise: value.monthlyIncomePaise,
      fixed_expenses_paise: value.fixedExpensesPaise,
      savings_allocation_paise: value.savingsAllocationPaise,
      other_commitments_paise: value.otherCommitmentsPaise,
    }, { onConflict: 'id' });
    if (profileError) return logDatabaseError('profile upsert', profileError);

    // Reuse an identical account if a previous request created it but failed before completion.
    const { data: existingAccount, error: lookupError } = await auth.supabase.from('accounts').select('id')
      .eq('user_id', auth.user.id)
      .eq('name', value.accountName)
      .eq('type', value.accountType)
      .eq('opening_balance_paise', value.openingBalancePaise)
      .eq('is_archived', false)
      .limit(1)
      .maybeSingle();
    if (lookupError) return logDatabaseError('initial account lookup', lookupError);

    let accountId = existingAccount?.id;
    if (!accountId) {
      const { data: account, error: accountError } = await auth.supabase.from('accounts').insert({
        user_id: auth.user.id,
        name: value.accountName,
        type: value.accountType,
        opening_balance_paise: value.openingBalancePaise,
      }).select('id').single();
      if (accountError) return logDatabaseError('initial account insert', accountError);
      accountId = account?.id;
    }
    if (!accountId) return apiJson({ error: 'Onboarding did not return the created account.' }, { status: 500 });

    // Mark complete only after an account exists; if this upsert fails, retry safely reuses it.
    const { error: completionError } = await auth.supabase.from('profiles').upsert({
      id: auth.user.id,
      monthly_income_paise: value.monthlyIncomePaise,
      fixed_expenses_paise: value.fixedExpensesPaise,
      savings_allocation_paise: value.savingsAllocationPaise,
      other_commitments_paise: value.otherCommitmentsPaise,
      onboarding_completed_at: new Date().toISOString(),
    }, { onConflict: 'id' });
    if (completionError) return logDatabaseError('profile completion upsert', completionError);

    const [{ data: profile, error: verifyProfileError }, { data: account, error: verifyAccountError }] = await Promise.all([
      auth.supabase.from('profiles').select('onboarding_completed_at,monthly_income_paise').eq('id', auth.user.id).maybeSingle(),
      auth.supabase.from('accounts').select('id').eq('id', accountId).eq('user_id', auth.user.id).maybeSingle(),
    ]);
    if (verifyProfileError) return logDatabaseError('profile completion check', verifyProfileError);
    if (verifyAccountError) return logDatabaseError('account completion check', verifyAccountError);
    if (!profile?.onboarding_completed_at || profile.monthly_income_paise === null || !account) {
      return apiJson({ error: 'Onboarding saved incompletely. Please submit the setup again.' }, { status: 500 });
    }

    return apiJson({ accountId }, { status: 201 });
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error('Unknown onboarding failure.');
    console.error('[onboarding] unexpected failure', { message: error.message });
    return apiJson({ error: error.message }, { status: 500 });
  }
}
