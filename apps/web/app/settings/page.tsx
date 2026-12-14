import { redirect } from 'next/navigation';
import { PageFrame } from '../../components/page-frame';
import { createSupabaseServerClient } from '../../lib/supabase/server';
import { SettingsWorkspace } from './workspace';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) redirect('/login');
  const [{ data: profile, error: profileError }, { data: accounts, error: accountsError }] = await Promise.all([
    supabase.from('profiles').select('display_name,avatar_url,monthly_income_paise,fixed_expenses_paise,savings_allocation_paise,other_commitments_paise').eq('id', user.id).maybeSingle(),
    supabase.from('accounts').select('id,name,type,is_archived').eq('user_id', user.id).order('created_at'),
  ]);
  if (profileError) console.error(`[settings] profile query failed: ${profileError.message}`);
  if (accountsError) console.error(`[settings] accounts query failed: ${accountsError.message}`);
  return <PageFrame active="/settings" section="Settings" title="Make it fit your life." description="Your profile and monthly plan stay editable as things change."><SettingsWorkspace email={user.email ?? ''} profile={profile} accounts={accounts ?? []} /></PageFrame>;
}
