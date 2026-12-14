import { PageFrame } from '../../components/page-frame';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../lib/supabase/server';
import { addPaise, formatINR, sumPaise, toSpendEntries, type LedgerTransaction } from '@spendcircle/domain';

export const dynamic = 'force-dynamic';

function safePaise(value: unknown) {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(parsed)) {
    const error = new Error('A stored paise value is outside the safe integer range.');
    console.error(`[insights] invalid paise value: ${error.message}`);
    return 0;
  }
  return parsed;
}

export default async function InsightsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) redirect('/login');
  const now = new Date();
  const monthParts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map((part) => [part.type, part.value]));
  const from = `${monthParts.year}-${monthParts.month}-01`;
  const to = `${monthParts.year}-${monthParts.month}-${new Date(Date.UTC(Number(monthParts.year), Number(monthParts.month), 0)).getUTCDate().toString().padStart(2, '0')}`;
  const [{ data: rows, error }, { data: categories, error: categoryError }] = await Promise.all([
    supabase.from('transactions').select('id,type,amount_paise,account_id,to_account_id,direction,verification,occurred_on,refund_of_id,is_commitment,reversed_at,category_id')
      .eq('user_id', user.id).gte('occurred_on', from).lte('occurred_on', to),
    supabase.from('categories').select('id,name').order('name'),
  ]);
  if (error) console.error(`[insights] transactions query failed: ${error.message}`);
  if (categoryError) console.error(`[insights] categories query failed: ${categoryError.message}`);
  const ledger: LedgerTransaction[] = (rows ?? []).map((row) => ({
    id: row.id, type: row.type, amountPaise: safePaise(row.amount_paise), accountId: row.account_id,
    toAccountId: row.to_account_id, direction: row.direction, verification: row.verification,
    occurredOn: row.occurred_on, refundOfId: row.refund_of_id, isCommitment: row.is_commitment, reversed: row.reversed_at !== null,
  }));
  const entries = toSpendEntries(ledger).filter((entry) => !entry.isCommitment);
  const confirmed = sumPaise(entries.filter((entry) => entry.verification === 'confirmed').map((entry) => entry.netPaise));
  const provisional = sumPaise(entries.filter((entry) => entry.verification === 'provisional').map((entry) => entry.netPaise));
  const confirmedCount = ledger.filter((entry) => !entry.reversed && entry.verification === 'confirmed' && ['expense', 'refund'].includes(entry.type)).length;
  const categoryNames = new Map((categories ?? []).map((category) => [category.id, category.name]));
  const totals = new Map<string, number>();
  for (const row of rows ?? []) {
    if (row.reversed_at !== null || row.verification !== 'confirmed' || !['expense', 'refund'].includes(row.type)) continue;
    const key = row.category_id ?? 'uncategorized';
    totals.set(key, addPaise(totals.get(key) ?? 0, safePaise(row.amount_paise) * (row.type === 'refund' ? -1 : 1)));
  }
  const categoryTotals = [...totals.entries()].map(([id, amountPaise]) => ({ id, name: categoryNames.get(id) ?? 'Uncategorized', amountPaise }))
    .filter((item) => item.amountPaise > 0).sort((a, b) => b.amountPaise - a.amountPaise);
  const max = Math.max(0, ...categoryTotals.map((item) => item.amountPaise));
  const monthLabel = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', month: 'long', year: 'numeric' }).format(now);

  return <PageFrame active="/insights" section="Insights" title="Your month, with perspective." description="Patterns drawn from your own confirmed ledger.">
    <div className="insight-summary"><article className="insight-stat"><span>Confirmed flexible spend</span><b>{formatINR(confirmed)}</b><small>{monthLabel}</small></article><article className="insight-stat"><span>Awaiting your confirmation</span><b>{formatINR(provisional)}</b><small>Provisional records</small></article><article className="insight-stat"><span>Confirmed records</span><b>{confirmedCount}</b><small>Expenses and refunds</small></article></div>
    <section className="panel feature-panel insight-panel"><div className="panel-heading"><div><p className="eyebrow">WHERE IT WENT</p><h2>Spending by category</h2></div><span className="feature-count">{categoryTotals.length}</span></div>
      {categoryTotals.length === 0 ? <div className="inline-empty"><b>Your spending story is just beginning.</b><span>Confirmed category totals will appear here after you record transactions.</span></div> : <div className="insight-category-list">{categoryTotals.map((category, index) => <div className="insight-category" key={category.id}><span className={`category-swatch ${['sage', 'amber', 'rose'][index % 3]}`} /><span>{category.name}</span><div className="category-track"><span className={['sage', 'amber', 'rose'][index % 3]} style={{ width: `${max ? (category.amountPaise / max) * 100 : 0}%` }} /></div><b>{formatINR(category.amountPaise)}</b></div>)}</div>}
    </section>
  </PageFrame>;
}
