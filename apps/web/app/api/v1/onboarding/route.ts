import { completeOnboarding } from '@spendcircle/api-contracts';
import { apiJson, validationError } from '../../../../lib/api/auth';
import { createSupabaseServerClient } from '../../../../lib/supabase/server';
import type { NextRequest } from 'next/server';

function databaseError(operation: string, error: { message: string; code?: string; details?: string | null }) {
  console.error(`[onboarding] ${operation} failed`, error);
  return apiJson({ error: error.message }, { status: 500 });
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (!user) return apiJson({ error: authError?.message || 'Not authenticated' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return validationError('Invalid JSON body.');
  }

  const parsed = completeOnboarding.safeParse(body);
  if (!parsed.success) return validationError(parsed.error.flatten());
  const value = parsed.data;
  const displayName = user.user_metadata?.full_name
    || user.user_metadata?.name
    || user.email?.split('@')[0]
    || 'User';

  try {
    const { error: profileError } = await supabase.from('profiles').upsert({
      id: user.id,
      display_name: displayName,
      monthly_income_paise: value.monthlyIncomePaise,
      fixed_expenses_paise: value.fixedExpensesPaise,
      savings_goal_paise: value.savingsAllocationPaise,
      other_commitments_paise: value.otherCommitmentsPaise,
      onboarding_completed_at: new Date().toISOString(),
    }, { onConflict: 'id' });
    if (profileError) return databaseError('profile upsert', profileError);

    const { data: existingAccount, error: lookupError } = await supabase.from('accounts').select('id')
      .eq('user_id', user.id)
      .eq('name', value.accountName)
      .eq('type', value.accountType)
      .eq('opening_balance_paise', value.openingBalancePaise)
      .eq('is_archived', false)
      .limit(1)
      .maybeSingle();
    if (lookupError) return databaseError('initial account lookup', lookupError);

    let accountId = existingAccount?.id;
    if (!accountId) {
      const { data: account, error: accountError } = await supabase.from('accounts').insert({
        user_id: user.id,
        name: value.accountName,
        type: value.accountType,
        opening_balance_paise: value.openingBalancePaise,
        is_archived: false,
      }).select('id').single();
      if (accountError) return databaseError('initial account insert', accountError);
      accountId = account?.id;
    }

    if (!accountId) {
      console.error('[onboarding] initial account insert returned no account id');
      return apiJson({ error: 'Onboarding did not return the created account.' }, { status: 500 });
    }

    return apiJson({ accountId }, { status: 201 });
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error('Unknown onboarding failure.');
    console.error('[onboarding] unexpected failure', error);
    return apiJson({ error: error.message }, { status: 500 });
  }
}
