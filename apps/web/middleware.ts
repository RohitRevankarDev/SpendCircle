import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseEnv, isSupabaseConfigured } from './lib/supabase/env';

function safeNext(value: string | null) {
  return value?.startsWith('/') && !value.startsWith('//') && !value.startsWith('/auth/') && !value.startsWith('/login') ? value : '/';
}

function redirectWithSession(url: URL, response: NextResponse) {
  const redirect = NextResponse.redirect(url);
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  for (const name of ['cache-control', 'expires', 'pragma']) {
    const value = response.headers.get(name);
    if (value) redirect.headers.set(name, value);
  }
  return redirect;
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === '/login') return NextResponse.next();

  if (!isSupabaseConfigured()) {
    const login = request.nextUrl.clone();
    login.pathname = '/login';
    login.search = '';
    login.searchParams.set('setup', 'supabase');
    return NextResponse.redirect(login);
  }
  if (pathname === '/auth/callback') return NextResponse.next();
  const { url, key } = getSupabaseEnv();
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers ?? {})) response.headers.set(name, value);
      },
    },
  });

  // Middleware only needs the locally stored session to refresh cookies and
  // route signed-in users. API handlers validate identity with getUser().
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user ?? null;
  const isLogin = pathname === '/login';
  const isOnboarding = pathname === '/onboarding';

  if (!user && !isLogin && pathname !== '/auth/callback') {
    const login = request.nextUrl.clone();
    login.pathname = '/login';
    login.search = '';
    login.searchParams.set('next', pathname + request.nextUrl.search);
    return redirectWithSession(login, response);
  }

  if (user) {
    const [{ data: profile }, { data: account }] = await Promise.all([
      supabase.from('profiles').select('monthly_income_paise,onboarding_completed_at').eq('id', user.id).maybeSingle(),
      supabase.from('accounts').select('id').eq('user_id', user.id).limit(1).maybeSingle(),
    ]);
    const needsOnboarding = !profile?.onboarding_completed_at || profile.monthly_income_paise === null || !account;

    if (needsOnboarding && !isOnboarding && !isLogin) {
      const onboarding = request.nextUrl.clone();
      onboarding.pathname = '/onboarding';
      onboarding.search = '';
      onboarding.searchParams.set('next', pathname + request.nextUrl.search);
      return redirectWithSession(onboarding, response);
    }

    if (isLogin) {
      const destination = request.nextUrl.clone();
      const next = safeNext(request.nextUrl.searchParams.get('next'));
      destination.pathname = needsOnboarding ? '/onboarding' : next.split('?')[0];
      destination.search = '';
      if (needsOnboarding && next !== '/') destination.searchParams.set('next', next);
      else if (!needsOnboarding && next.includes('?')) destination.search = next.slice(next.indexOf('?'));
      return redirectWithSession(destination, response);
    }
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$|api/).*)'],
};
