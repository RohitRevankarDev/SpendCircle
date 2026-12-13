import { createTransaction, listTransactions } from '@spendcircle/api-contracts';
import { apiJson, isApiError, requireApiUser, supabaseFailure, validationError } from '../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

function istDate(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const parsed = listTransactions.safeParse(Object.fromEntries(request.nextUrl.searchParams.entries()));
  if (!parsed.success) return validationError(parsed.error.flatten());
  const filters = parsed.data;
  let query = auth.supabase.from('transactions')
    .select('id,type,amount_paise,account_id,to_account_id,direction,verification,source,category_id,merchant,note,occurred_at,occurred_on,is_commitment,reversed_at,created_at')
    .eq('user_id', auth.user.id).order('occurred_at', { ascending: false }).limit(filters.limit);
  if (filters.accountId) query = query.or(`account_id.eq.${filters.accountId},to_account_id.eq.${filters.accountId}`);
  if (filters.categoryId) query = query.eq('category_id', filters.categoryId);
  if (filters.type) query = query.eq('type', filters.type);
  if (filters.from) query = query.gte('occurred_on', filters.from);
  if (filters.to) query = query.lte('occurred_on', filters.to);
  if (filters.q) query = query.ilike('merchant', `%${filters.q.replace(/[%,_]/g, '\\$&')}%`);
  const { data, error } = await query;
  const failure = supabaseFailure(error);
  if (failure) return failure;
  return apiJson({ transactions: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  let body: unknown;
  try { body = await request.json(); } catch { return validationError('Invalid JSON body.'); }
  const parsed = createTransaction.safeParse(body);
  if (!parsed.success) return validationError(parsed.error.flatten());

  const value = parsed.data;
  const occurredAt = value.occurredAt ? new Date(value.occurredAt) : new Date();
  const row = {
    user_id: auth.user.id,
    type: value.type,
    amount_paise: value.amountPaise,
    account_id: value.accountId,
    to_account_id: value.type === 'transfer' ? value.toAccountId : null,
    direction: value.type === 'adjustment' ? value.direction : null,
    verification: value.verification,
    source: 'manual' as const,
    category_id: value.type === 'transfer' ? null : (value.categoryId ?? null),
    merchant: value.merchant ?? null,
    note: value.note ?? null,
    occurred_at: occurredAt.toISOString(),
    occurred_on: istDate(occurredAt),
    refund_of_id: value.type === 'refund' ? (value.refundOfId ?? null) : null,
    is_commitment: value.type === 'expense' ? value.isCommitment : false,
  };
  const { data, error } = await auth.supabase.from('transactions').insert(row)
    .select('id,type,amount_paise,account_id,to_account_id,direction,verification,source,category_id,merchant,note,occurred_at,occurred_on,is_commitment,reversed_at,created_at').single();
  const failure = supabaseFailure(error);
  if (failure) return failure;
  return apiJson({ transaction: data }, { status: 201 });
}
