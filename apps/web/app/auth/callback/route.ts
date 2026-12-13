import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '../../../lib/supabase/server';

function safeNext(value: string | null) {
  return value?.startsWith('/') && !value.startsWith('//') && !value.startsWith('/auth/') && !value.startsWith('/login') ? value : '/';
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const supabase = await createSupabaseServerClient();

  if (!code) return NextResponse.redirect(new URL('/login?error=missing_auth_code', origin));

  const flowId = searchParams.get('sb_flow_id');
  const { error } = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
  if (error) return NextResponse.redirect(new URL('/login?error=confirmation_failed', origin));

  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const [{ data: profile }, { data: account }] = await Promise.all([
      supabase.from('profiles').select('onboarding_completed_at,monthly_income_paise').eq('id', user.id).maybeSingle(),
      supabase.from('accounts').select('id').eq('user_id', user.id).limit(1).maybeSingle(),
    ]);
    if (!profile?.onboarding_completed_at || profile.monthly_income_paise === null || !account) {
      return NextResponse.redirect(new URL('/onboarding', origin));
    }
  }

  return NextResponse.redirect(new URL(safeNext(searchParams.get('next')), origin));
}
