import { completeOnboarding } from '@spendcircle/api-contracts';
import { apiJson, validationError } from '../../../../lib/api/auth';
import { createSupabaseServerClient } from '../../../../lib/supabase/server';
import { safeWrite } from '../../../../lib/supabase/safe-write';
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
    const profilePayload = {
      id: user.id,
      display_name: displayName,
      monthly_income_paise: value.monthlyIncomePaise,
      fixed_expenses_paise: value.fixedExpensesPaise,
      savings_allocation_paise: value.savingsAllocationPaise,
      other_commitments_paise: value.otherCommitmentsPaise,
      onboarding_completed_at: new Date().toISOString(),
    };
    const { error: profileError } = await safeWrite(
      (payload) => supabase.from('profiles').upsert(payload, { onConflict: 'id' }),
      profilePayload,
    );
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
      const accountPayload = {
        user_id: user.id,
        name: value.accountName,
        type: value.accountType,
        opening_balance_paise: value.openingBalancePaise,
        is_archived: false,
      };
      const { data: account, error: accountError } = await safeWrite(
        (payload) => supabase.from('accounts').insert(payload).select('id').single(),
        accountPayload,
      );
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
