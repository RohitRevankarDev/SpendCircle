import { redirect } from 'next/navigation';
import { PageFrame } from '../../components/page-frame';
import { createSupabaseServerClient } from '../../lib/supabase/server';
import { CirclesWorkspace } from './workspace';

export const dynamic = 'force-dynamic';

export default async function CirclesPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) redirect('/login');
  const [{ data: circles, error }] = await Promise.all([supabase.from('circles').select('id,name,owner_id,created_at').order('created_at', { ascending: false })]);
  if (error) console.error(`[circles] circles query failed: ${error.message}`);
  return <PageFrame active="/circles" section="Circles" title="Make room for together." description="Shared expenses, clear balances, and fewer awkward reminders."><CirclesWorkspace initialCircles={circles ?? []} currentUserId={user.id} /></PageFrame>;
}
