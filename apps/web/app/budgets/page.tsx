import { redirect } from 'next/navigation';
import { PageFrame } from '../../components/page-frame';
import { createSupabaseServerClient } from '../../lib/supabase/server';
import { BudgetsWorkspace } from './workspace';
import { addPaise } from '@spendcircle/domain';

export const dynamic = 'force-dynamic';

export default async function BudgetsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const dateParts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((part) => [part.type, part.value]));
  const today = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
  const monthStart = `${dateParts.year}-${dateParts.month}-01`;
  const todayUtc = new Date(`${today}T00:00:00Z`);
  const mondayUtc = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), todayUtc.getUTCDate() - ((todayUtc.getUTCDay() + 6) % 7)));
  const weekStart = mondayUtc.toISOString().slice(0, 10);
  const from = weekStart < monthStart ? weekStart : monthStart;
  const [{ data: budgets, error: budgetsError }, { data: categories, error: categoriesError }, { data: transactions, error: transactionsError }] = await Promise.all([
    supabase.from('budgets').select('id,name,period_type,category_id,limit_paise,is_active,budget_alerts(threshold_percent,is_enabled)').eq('is_active', true).order('created_at', { ascending: false }),
    supabase.from('categories').select('id,name').order('name'),
    supabase.from('transactions').select('type,amount_paise,category_id,occurred_on,verification,is_commitment,reversed_at').eq('user_id', user.id).gte('occurred_on', from).lte('occurred_on', today),
  ]);
  if (budgetsError || categoriesError || transactionsError) throw new Error('Could not load budgets.');
  const budgetData = (budgets ?? []).map((budget) => {
    const budgetStart = budget.period_type === 'weekly' ? weekStart : monthStart;
    const matching = (transactions ?? []).filter((transaction) => transaction.occurred_on >= budgetStart && transaction.reversed_at === null && transaction.verification === 'confirmed' && !transaction.is_commitment && ['expense', 'refund'].includes(transaction.type) && (budget.category_id === null || budget.category_id === transaction.category_id));
    const spentPaise = matching.reduce((total, transaction) => {
      const parsed = typeof transaction.amount_paise === 'number' ? transaction.amount_paise : Number(transaction.amount_paise);
      if (!Number.isSafeInteger(parsed)) throw new Error('A stored paise value is outside the safe integer range.');
      return addPaise(total, parsed * (transaction.type === 'refund' ? -1 : 1));
    }, 0);
    return { ...budget, spentPaise: Math.max(0, spentPaise) };
  });
  return <PageFrame active="/budgets" section="Budgets" title="Give your plans a little shape." description="A gentle guide for the things you want to keep in view."><BudgetsWorkspace budgets={budgetData} categories={categories ?? []} /></PageFrame>;
}
