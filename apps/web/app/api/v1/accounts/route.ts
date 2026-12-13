import { createAccount } from '@spendcircle/api-contracts';
import { apiJson, isApiError, requireApiUser, supabaseFailure, validationError } from '../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { data, error } = await auth.supabase.from('accounts')
    .select('id,name,type,institution,last4,opening_balance_paise,is_archived,created_at')
    .eq('user_id', auth.user.id).order('created_at');
  const failure = supabaseFailure(error);
  if (failure) return failure;
  const { data: balances, error: balanceError } = await auth.supabase.from('account_balances')
    .select('account_id,confirmed_balance_paise,provisional_delta_paise').eq('user_id', auth.user.id);
  const balanceFailure = supabaseFailure(balanceError);
  if (balanceFailure) return balanceFailure;
  return apiJson({ accounts: (data ?? []).map((account) => ({
    ...account,
    balance: balances?.find((balance) => balance.account_id === account.id) ?? null,
  })) });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  let body: unknown;
  try { body = await request.json(); } catch { return validationError('Invalid JSON body.'); }
  const parsed = createAccount.safeParse(body);
  if (!parsed.success) return validationError(parsed.error.flatten());
  const value = parsed.data;
  const { data, error } = await auth.supabase.from('accounts').insert({
    user_id: auth.user.id,
    name: value.name,
    type: value.type,
    institution: value.institution ?? null,
    last4: value.last4 ?? null,
    opening_balance_paise: value.openingBalancePaise,
  }).select('id,name,type,institution,last4,opening_balance_paise,is_archived,created_at').single();
  const failure = supabaseFailure(error);
  if (failure) return failure;
  return apiJson({ account: data }, { status: 201 });
}
