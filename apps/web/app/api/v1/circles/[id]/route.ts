import { apiJson, apiError, isApiError, requireApiUser, supabaseFailure } from '../../../../../lib/api/auth';
import type { NextRequest } from 'next/server';

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { id } = await context.params;
  const [{ data: circle, error: circleError }, { data: members, error: membersError }, { data: expenses, error: expensesError }, { data: settlements, error: settlementsError }] = await Promise.all([
    auth.supabase.from('circles').select('id,name,owner_id,created_at').eq('id', id).maybeSingle(),
    auth.supabase.rpc('circle_member_profiles', { p_circle_id: id }),
    auth.supabase.from('shared_expenses').select('id,paid_by,amount_paise,description,expense_date,split_method,created_by,expense_splits(user_id,amount_paise)')
      .eq('circle_id', id).order('expense_date', { ascending: false }),
    auth.supabase.from('settlements').select('id,from_user,to_user,amount_paise,settled_on,note,created_by')
      .eq('circle_id', id).order('settled_on', { ascending: false }),
  ]);
  const failure = supabaseFailure(circleError ?? membersError ?? expensesError ?? settlementsError);
  if (failure) return failure;
  if (!circle) return apiError(404, 'not_found', 'The circle was not found.');
  return apiJson({ circle, members: members ?? [], expenses: expenses ?? [], settlements: settlements ?? [] });
}
