import { redirect } from 'next/navigation';
import { PageFrame } from '../../components/page-frame';
import { createSupabaseServerClient } from '../../lib/supabase/server';
import { LedgerWorkspace } from './workspace';

export const dynamic = 'force-dynamic';

export default async function LedgerPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const [{ data: accounts }, { data: categories }, { data: transactions }] = await Promise.all([
    supabase.from('accounts').select('id,name,type,institution,last4,opening_balance_paise,is_archived').eq('user_id', user.id).order('created_at'),
    supabase.from('categories').select('id,name,kind').order('name'),
    supabase.from('transactions').select('id,type,amount_paise,account_id,to_account_id,direction,verification,category_id,merchant,note,occurred_on,occurred_at,is_commitment,reversed_at')
      .eq('user_id', user.id).order('occurred_at', { ascending: false }).limit(100),
  ]);
  if (accounts === null || categories === null || transactions === null) throw new Error('Could not load your ledger.');
  const { data: balances } = await supabase.from('account_balances').select('account_id,confirmed_balance_paise,provisional_delta_paise').eq('user_id', user.id);
  const accountList = accounts.map((account) => ({ ...account, balance: balances?.find((balance) => balance.account_id === account.id) ?? null }));
  return <PageFrame active="/ledger" section="Ledger" title="A clear view of it all." description="Your accounts, expenses, and money in motion."><LedgerWorkspace accounts={accountList} categories={categories} transactions={transactions} /></PageFrame>;
}
