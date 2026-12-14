import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '../../../lib/supabase/server';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const supabase = await createSupabaseServerClient();

  if (!code) return NextResponse.redirect(new URL('/login?error=missing_auth_code', origin));

  const flowId = searchParams.get('sb_flow_id');
  const { error } = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
  if (error) return NextResponse.redirect(new URL('/login?error=confirmation_failed', origin));

  return NextResponse.redirect(new URL('/', origin));
}
