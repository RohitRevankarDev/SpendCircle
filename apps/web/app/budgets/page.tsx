import { redirect } from 'next/navigation';
import { PageFrame } from '../../components/page-frame';
import { createSupabaseServerClient } from '../../lib/supabase/server';
import { BudgetsWorkspace } from './workspace';
import { addPaise } from '@spendcircle/domain';

export const dynamic = 'force-dynamic';

function safePaise(value: unknown, label: string) {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(parsed)) {
    const error = new Error('A stored paise value is outside the safe integer range.');
    console.error(`[budgets] ${label}: ${error.message}`);
    return 0;
  }
  return parsed;
}

export default async function BudgetsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) redirect('/login');
  const dateParts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((part) => [part.type, part.value]));
  const today = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
  const monthStart = `${dateParts.year}-${dateParts.month}-01`;
  const todayUtc = new Date(`${today}T00:00:00Z`);
  const mondayUtc = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), todayUtc.getUTCDate() - ((todayUtc.getUTCDay() + 6) % 7)));
  const weekStart = mondayUtc.toISOString().slice(0, 10);
  const from = weekStart < monthStart ? weekStart : monthStart;
  const [{ data: budgets, error: budgetsError }, { data: categories, error: categoriesError }, { data: transactions, error: transactionsError }, { data: profile, error: profileError }] = await Promise.all([
    supabase.from('budgets').select('id,name,period_type,category_id,limit_paise,is_active,budget_alerts(threshold_percent,is_enabled)').eq('is_active', true).order('created_at', { ascending: false }),
    supabase.from('categories').select('id,name').order('name'),
    supabase.from('transactions').select('type,amount_paise,category_id,occurred_on,verification,is_commitment,reversed_at').eq('user_id', user.id).gte('occurred_on', from).lte('occurred_on', today),
    supabase.from('profiles').select('monthly_income_paise,fixed_expenses_paise,savings_allocation_paise,other_commitments_paise').eq('id', user.id).maybeSingle(),
  ]);
  if (budgetsError) console.error(`[budgets] budgets query failed: ${budgetsError.message}`);
  if (categoriesError) console.error(`[budgets] categories query failed: ${categoriesError.message}`);
  if (transactionsError) console.error(`[budgets] transactions query failed: ${transactionsError.message}`);
  if (profileError) console.error(`[budgets] profile query failed: ${profileError.message}`);
  const budgetData = (budgets ?? []).map((budget) => {
    const budgetStart = budget.period_type === 'weekly' ? weekStart : monthStart;
    const matching = (transactions ?? []).filter((transaction) => transaction.occurred_on >= budgetStart && transaction.reversed_at === null && transaction.verification === 'confirmed' && !transaction.is_commitment && ['expense', 'refund'].includes(transaction.type) && (budget.category_id === null || budget.category_id === transaction.category_id));
    const spentPaise = matching.reduce((total, transaction) => {
      const parsed = safePaise(transaction.amount_paise, 'invalid transaction amount');
      return addPaise(total, parsed * (transaction.type === 'refund' ? -1 : 1));
    }, 0);
    return { ...budget, spentPaise: Math.max(0, spentPaise) };
  });
  return <PageFrame active="/budgets" section="Budgets" title="Give your plans a little shape." description="A gentle guide for the things you want to keep in view."><BudgetsWorkspace budgets={budgetData} categories={categories ?? []} plan={{ income: safePaise(profile?.monthly_income_paise, 'invalid monthly income'), fixed: safePaise(profile?.fixed_expenses_paise, 'invalid fixed expenses'), savings: safePaise(profile?.savings_allocation_paise, 'invalid savings allocation'), commitments: safePaise(profile?.other_commitments_paise, 'invalid other commitments'), spent: (transactions ?? []).filter((row) => row.type === 'expense' && row.verification === 'confirmed' && !row.is_commitment && !row.reversed_at).reduce((n, row) => n + safePaise(row.amount_paise, 'invalid transaction amount'), 0) }} /></PageFrame>;
}
