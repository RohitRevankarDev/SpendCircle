import { redirect } from 'next/navigation';
import { PageFrame } from '../../components/page-frame';
import { createSupabaseServerClient } from '../../lib/supabase/server';
import { LedgerWorkspace } from './workspace';

export const dynamic = 'force-dynamic';

export default async function LedgerPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) redirect('/login');
  const [{ data: accountData, error: accountsError }, { data: categoryData, error: categoriesError }, { data: transactionData, error: transactionsError }, { data: balanceData, error: balancesError }] = await Promise.all([
    supabase.from('accounts').select('id,name,type,institution,last4,opening_balance_paise,is_archived').eq('user_id', user.id).order('created_at'),
    supabase.from('categories').select('id,name,kind').order('name'),
    supabase.from('transactions').select('id,type,amount_paise,account_id,to_account_id,direction,verification,category_id,merchant,note,occurred_on,occurred_at,is_commitment,reversed_at')
      .eq('user_id', user.id).order('occurred_at', { ascending: false }).limit(100),
    supabase.from('account_balances').select('account_id,confirmed_balance_paise,provisional_delta_paise').eq('user_id', user.id),
  ]);
  for (const [query, error] of [['accounts', accountsError], ['categories', categoriesError], ['transactions', transactionsError]] as const) if (error) console.error(`[ledger] ${query} query failed: ${error.message}`);
  const accounts = accountData ?? [];
  const categories = categoryData ?? [];
  const transactions = transactionData ?? [];
  if (balancesError) console.error(`[ledger] balances query failed: ${balancesError.message}`);
  const balances = balanceData ?? [];
  const accountList = accounts.map((account) => ({ ...account, balance: balances?.find((balance) => balance.account_id === account.id) ?? null }));
  return <PageFrame active="/ledger" section="Ledger" title="A clear view of it all." description="Your accounts, expenses, and money in motion."><LedgerWorkspace accounts={accountList} categories={categories} transactions={transactions} /></PageFrame>;
}
