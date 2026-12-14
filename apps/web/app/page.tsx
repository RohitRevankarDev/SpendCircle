import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, BookText, CalendarDays, ChartNoAxesCombined, Ellipsis, Home as HomeIcon, Settings, Sparkles, TrendingUp, UsersRound } from 'lucide-react';
import { addPaise, computeDailyAllowance, formatINR, sumPaise, toSpendEntries, type LedgerTransaction } from '@spendcircle/domain';
import { createSupabaseServerClient } from '../lib/supabase/server';
import { LogoutButton } from './logout-button';
import { QuickAdd } from './quick-add';

const IST = 'Asia/Kolkata';

function istParts(date: Date) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map((part) => [part.type, part.value]));
}
function isoInIst(date: Date) { const p = istParts(date); return `${p.year}-${p.month}-${p.day}`; }
function safePaise(value: unknown) {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(parsed)) {
    const error = new Error('A stored paise value is outside the safe integer range.');
    console.error(`[home] invalid paise value: ${error.message}`);
    return 0;
  }
  return parsed;
}
function labelForType(type: string, direction: string | null) {
  if (type === 'expense') return 'Expense';
  if (type === 'income') return 'Income';
  if (type === 'refund') return 'Refund';
  if (type === 'transfer') return 'Transfer';
  return direction === 'in' ? 'Balance adjustment' : 'Balance adjustment';
}
function signedAmount(type: string, direction: string | null, amount: number) {
  if (type === 'expense' || (type === 'adjustment' && direction === 'out')) return `−${formatINR(amount)}`;
  if (type === 'transfer') return `↔ ${formatINR(amount)}`;
  return `+${formatINR(amount)}`;
}

export const dynamic = 'force-dynamic';

export default async function Home() {
  const supabase = await createSupabaseServerClient();
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) redirect('/login');

  const now = new Date();
  const parts = istParts(now);
  const today = isoInIst(now);
  const periodStart = `${parts.year}-${parts.month}-01`;
  const periodEnd = `${parts.year}-${parts.month}-${new Date(Date.UTC(Number(parts.year), Number(parts.month), 0)).getUTCDate().toString().padStart(2, '0')}`;
  const [
    { data: profile, error: profileError },
    { data: transactionRows, error: transactionsError },
    { data: categoryRows, error: categoriesError },
    { data: circleRows, error: circlesError },
    { data: accountRows, error: accountsError },
  ] = await Promise.all([
    supabase.from('profiles').select('display_name,avatar_url,timezone,monthly_income_paise,fixed_expenses_paise,savings_allocation_paise,other_commitments_paise,onboarding_completed_at').eq('id', user.id).maybeSingle(),
    supabase.from('transactions').select('id,type,amount_paise,account_id,to_account_id,direction,verification,occurred_on,refund_of_id,is_commitment,reversed_at,merchant,note,category_id,occurred_at')
      .eq('user_id', user.id).gte('occurred_on', periodStart).lte('occurred_on', periodEnd).order('occurred_at', { ascending: false }),
    supabase.from('categories').select('id,name,kind').order('name'),
    supabase.from('circles').select('id,name,circle_members(user_id,role)').order('created_at', { ascending: false }),
    supabase.from('accounts').select('id,name').eq('user_id', user.id).eq('is_archived', false).order('created_at'),
  ]);
  if (profileError) console.error(`[home] profile query failed: ${profileError.message}`);
  if (transactionsError) console.error(`[home] transactions query failed: ${transactionsError.message}`);
  if (categoriesError) console.error(`[home] categories query failed: ${categoriesError.message}`);
  if (circlesError) console.error(`[home] circles query failed: ${circlesError.message}`);
  if (accountsError) console.error(`[home] accounts query failed: ${accountsError.message}`);
  if (!profileError && (!profile?.onboarding_completed_at || profile.monthly_income_paise === null)) redirect('/onboarding');

  const rows = transactionRows ?? [];
  const ledger: LedgerTransaction[] = rows.map((row) => ({
    id: row.id,
    type: row.type,
    amountPaise: safePaise(row.amount_paise),
    accountId: row.account_id,
    toAccountId: row.to_account_id,
    direction: row.direction,
    verification: row.verification,
    occurredOn: row.occurred_on,
    refundOfId: row.refund_of_id,
    isCommitment: row.is_commitment,
    reversed: row.reversed_at !== null,
  }));
  const spendEntries = toSpendEntries(ledger);
  const allowanceData = computeDailyAllowance({
    today,
    periodStart,
    periodEnd,
    incomePaise: safePaise(profile?.monthly_income_paise),
    fixedExpensesPaise: safePaise(profile?.fixed_expenses_paise),
    savingsPaise: safePaise(profile?.savings_allocation_paise),
    otherCommitmentsPaise: safePaise(profile?.other_commitments_paise),
    spending: spendEntries,
  });
  const allowance = allowanceData.todaysAllowancePaise ?? 0;
  const spentConfirmed = allowanceData.spentTodayConfirmedPaise;
  const spentProvisional = allowanceData.spentTodayProvisionalPaise;
  const remaining = allowanceData.remainingTodayWithProvisionalPaise ?? 0;
  const flexiblePool = allowanceData.flexiblePoolPaise ?? 0;
  const dailyFormula = allowanceData.remainingDays > 0 ? Math.floor(flexiblePool / allowanceData.remainingDays) : 0;
  const paceLevel = allowanceData.alertWithProvisional;
  const paceLabel = paceLevel === 'over' ? 'Over Daily Limit' : ['75', '90', '100'].includes(paceLevel) ? 'Watch Pace' : 'On Track';
  const confirmedPct = allowance > 0 ? Math.min(100, (spentConfirmed / allowance) * 100) : 0;
  const provisionalPct = allowance > 0 ? Math.min(100 - confirmedPct, (spentProvisional / allowance) * 100) : 0;
  const todayLabel = new Intl.DateTimeFormat('en-IN', { timeZone: IST, weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  const monthLabel = new Intl.DateTimeFormat('en-IN', { timeZone: IST, month: 'long', year: 'numeric' }).format(now);
  const categories = new Map((categoryRows ?? []).map((category) => [category.id, category.name]));
  const categoryAmounts = new Map<string, number>();
  for (const row of rows) {
    if (row.reversed_at !== null || row.verification !== 'confirmed' || !['expense', 'refund'].includes(row.type)) continue;
    const category = row.category_id ?? 'uncategorized';
    const amount = safePaise(row.amount_paise) * (row.type === 'refund' ? -1 : 1);
    categoryAmounts.set(category, addPaise(categoryAmounts.get(category) ?? 0, amount));
  }
  const categoryRowsForDisplay = [...categoryAmounts.entries()].map(([id, amountPaise]) => ({ id, amountPaise, name: categories.get(id) ?? 'Uncategorized' }))
    .filter((item) => item.amountPaise > 0).sort((a, b) => b.amountPaise - a.amountPaise).slice(0, 3);
  const categoryMax = Math.max(0, ...categoryRowsForDisplay.map((item) => item.amountPaise));
  const todayTransactions = rows.filter((row) => row.occurred_on === today && row.reversed_at === null).slice(0, 5);
  const monthSpendEntries = spendEntries.filter((entry) => !entry.isCommitment && entry.date >= periodStart && entry.date <= periodEnd && entry.verification === 'confirmed');
  const monthSpent = sumPaise(monthSpendEntries.map((entry) => entry.netPaise));
  const circles = circleRows ?? [];
  const activeCircle = circles[0];
  let sharedExpenseTotal = 0;
  let sharedExpenseCount = 0;
  if (activeCircle) {
    const { data: expenses, error: expensesError } = await supabase.from('shared_expenses').select('amount_paise')
      .eq('circle_id', activeCircle.id).gte('expense_date', periodStart).lte('expense_date', periodEnd);
    if (expensesError) console.error(`[home] shared expenses query failed: ${expensesError.message}`);
    sharedExpenseTotal = sumPaise((expenses ?? []).map((expense) => safePaise(expense.amount_paise)));
    sharedExpenseCount = expenses?.length ?? 0;
  }
  const displayName = profile?.display_name ?? user.user_metadata.full_name ?? user.user_metadata.name ?? user.email ?? '';
  const initial = displayName.trim().slice(0, 1).toUpperCase();
  const avatarColors = ['avatar-lilac', 'avatar-blue', 'avatar-peach'];
  const icon = (name: 'home' | 'ledger' | 'circle' | 'chart' | 'settings' | 'arrow' | 'spark' | 'dots' | 'calendar' | 'up', size = 19) => {
    const icons = { home: HomeIcon, ledger: BookText, circle: UsersRound, chart: ChartNoAxesCombined, settings: Settings, arrow: ArrowRight, spark: Sparkles, dots: Ellipsis, calendar: CalendarDays, up: TrendingUp };
    const Icon = icons[name];
    return <Icon size={size} strokeWidth={1.7} aria-hidden="true" />;
  };

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/" aria-label="SpendCircle home"><span className="brand-mark"><span /></span><span className="brand-word">spend<span>circle</span></span></Link>
        <div className="workspace-label">YOUR SPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <Link prefetch className="nav-link active" href="/">{icon('home')}<span>Today</span><span className="nav-dot" /></Link>
          <Link prefetch className="nav-link" href="/ledger">{icon('ledger')}<span>Ledger</span></Link>
          <Link prefetch className="nav-link" href="/circles">{icon('circle')}<span>Circles</span><span className="nav-count">{circles.length}</span></Link>
          <Link prefetch className="nav-link" href="/insights">{icon('chart')}<span>Insights</span></Link>
          <Link prefetch className="nav-link" href="/budgets">{icon('calendar')}<span>Budgets</span></Link>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note"><span className="note-spark">{icon('spark', 16)}</span><p>Small choices add up.<br /><b>Your plan adjusts with you.</b></p><span className="note-orbit" /></div>
          <Link prefetch className="nav-link muted-nav" href="/settings">{icon('settings')}<span>Settings</span></Link>
          <div className="profile-row"><div className="profile-avatar">{initial}</div><div className="profile-text"><b>{displayName}</b><span>{user.email}</span></div><LogoutButton /></div>
        </div>
      </aside>

      <section className="main-column">
        <header className="topbar"><div className="breadcrumb"><span>My money</span><span className="crumb-slash">/</span><b>Today</b></div><div className="top-actions"><QuickAdd accounts={accountRows ?? []} categories={categoryRows ?? []} today={today} /><button className="date-button" type="button">{icon('calendar', 16)}{todayLabel}</button><div className="mobile-profile" aria-label="Signed in user">{initial}</div></div></header>
        <div className="page-content">
          <div className="welcome-row"><div><p className="eyebrow">YOUR DAILY MONEY MOMENT</p><h1>A little clarity,<br className="mobile-break" /> a lot more <em>calm.</em></h1></div><p className="welcome-copy">Your money, gathered in one place.<br />Here&apos;s what today looks like.</p></div>

          <section className="allowance-card" aria-labelledby="allowance-title">
            <div className="allowance-copy"><div className="card-kicker"><span className="live-pulse" /> TODAY&apos;S FLEXIBLE MONEY <span className="kicker-divider" /> {todayLabel.toUpperCase()}</div><h2 id="allowance-title">{allowanceData.todaysAllowancePaise === null ? 'Set your plan' : formatINR(allowance)}</h2><p className="allowance-caption">{allowanceData.todaysAllowancePaise === null ? 'Add a monthly income to see your daily guide' : 'is yours to spend today'}</p><div className="allowance-formula" aria-live="polite">Flexible pool {formatINR(flexiblePool)} ÷ {allowanceData.remainingDays} days left = {formatINR(dailyFormula)}/day <span className={`pace-badge ${paceLevel === 'over' ? 'pace-over' : paceLabel === 'Watch Pace' ? 'pace-watch' : 'pace-on-track'}`}>{paceLabel}</span></div><div className="allowance-status"><span className="status-icon">{icon('spark', 15)}</span><span><b>{remaining < 0 ? 'Your pace is above today’s guide.' : 'Your daily guide moves with you.'}</b> {remaining < 0 ? 'Your plan will recalculate tomorrow.' : 'Yesterday’s spending carries into tomorrow’s number.'}</span></div></div>
            <div className="allowance-art" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit orbit-three" /><div className="orbit-core"><span>₹</span></div><div className="orbit-tag tag-top"><span>↗</span> YOUR PACE</div><div className="orbit-tag tag-bottom">A LITTLE AT A TIME</div><span className="art-star star-one">✳</span><span className="art-star star-two">·</span></div>
            <div className="allowance-footer"><div className="spent-summary"><div className="spent-label"><span className="spent-legend confirmed-key" /> Used today <b>{formatINR(spentConfirmed)}</b>{spentProvisional > 0 && <><span className="spent-legend provisional-key" /> Pending <b>{formatINR(spentProvisional)}</b></>}</div><div className="spent-meter" role="img" aria-label={`${Math.round(confirmedPct)} percent confirmed and ${Math.round(provisionalPct)} percent provisional spend`}><span className="meter-confirmed" style={{ width: `${confirmedPct}%` }} /><span className="meter-provisional" style={{ width: `${provisionalPct}%` }} /></div><div className="meter-caption"><span>₹0</span><span>{formatINR(allowance)} daily guide</span></div></div><div className="left-today"><span>LEFT, INCLUDING PENDING</span><b className={remaining < 0 ? 'over-budget' : ''}>{formatINR(remaining)}</b></div></div>
          </section>

          <div className="summary-strip">
            <div className="summary-item"><span className="summary-icon green-icon">{icon('up', 18)}</span><div><span>Flexible pool this month</span><b>{formatINR(allowanceData.flexiblePoolPaise ?? 0)}</b></div><small>after plans &amp; savings</small></div><div className="summary-separator" />
            <div className="summary-item"><span className="summary-icon gold-icon">{icon('calendar', 17)}</span><div><span>Days to make it count</span><b>{allowanceData.remainingDays} <i>days</i></b></div><small>{monthLabel}</small></div><div className="summary-separator" />
            <div className="summary-item"><span className="summary-icon lilac-icon">{icon('spark', 17)}</span><div><span>Monthly savings goal</span><b>{formatINR(safePaise(profile?.savings_allocation_paise))}</b></div><small>your intention</small></div>
          </div>

          <div className="dashboard-grid">
            <section className="panel activity-panel">
              <div className="panel-heading"><div><p className="eyebrow">THE LITTLE THINGS</p><h2>Today&apos;s activity</h2></div><Link className="text-link" href="/ledger">Full ledger {icon('arrow', 15)}</Link></div>
              <div className="activity-list">{todayTransactions.length === 0 ? <div className="empty-activity"><span className="empty-mark">{icon('ledger', 18)}</span><b>Your day is open.</b><span>New transactions will show up here.</span><Link href="/ledger">Open your ledger {icon('arrow', 13)}</Link></div> : todayTransactions.map((tx) => {
                const merchant = tx.merchant?.trim() || labelForType(tx.type, tx.direction);
                const time = new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit' }).format(new Date(tx.occurred_at));
                return <article className="transaction" key={tx.id}><div className="merchant-mark">{merchant.slice(0, 2).toUpperCase()}</div><div className="transaction-main"><b>{merchant}</b><span>{tx.note || labelForType(tx.type, tx.direction)} · {time}</span></div><div className="transaction-end"><b>{signedAmount(tx.type, tx.direction, safePaise(tx.amount_paise))}</b><span>{tx.verification === 'provisional' ? 'Awaiting confirmation' : time}</span></div>{tx.verification === 'provisional' && <div className="provisional-tag"><span /> To confirm</div>}</article>;
              })}</div>
              {todayTransactions.some((tx) => tx.verification === 'provisional') && <div className="activity-footnote"><span className="footnote-check">·</span> A notification is waiting for your confirmation.</div>}
            </section>

            <section className="panel rhythm-panel">
              <div className="panel-heading"><div><p className="eyebrow">NO SURPRISES HERE</p><h2>Your month, in rhythm</h2></div><Link className="icon-button" href="/insights" aria-label="More spending insights">{icon('dots')}</Link></div>
              <div className="rhythm-total"><b>{formatINR(monthSpent)}</b><span>confirmed spend <i>·</i> {monthLabel}</span></div>
              <div className="category-list">{categoryRowsForDisplay.length === 0 ? <p className="empty-category">Category totals will appear as you record spending.</p> : categoryRowsForDisplay.map((category, index) => <div className="category-row" key={category.id}><span className={`category-swatch ${['sage', 'amber', 'rose'][index]}`} /><span className="category-label">{category.name}</span><div className="category-track"><span className={['sage', 'amber', 'rose'][index]} style={{ width: `${categoryMax ? (category.amountPaise / categoryMax) * 100 : 0}%` }} /></div><b>{formatINR(category.amountPaise)}</b></div>)}</div>
              <Link className="panel-bottom-link" href="/insights">See your spending story {icon('arrow', 15)}</Link>
            </section>

            <section className="circle-card">
              <div className="circle-card-top"><span className="circle-symbol">{icon('circle', 19)}</span><span className="circle-label">MONEY, TOGETHER</span><Link className="icon-button" href="/circles" aria-label="Open circles">{icon('dots')}</Link></div>
              {activeCircle ? <><div className="circle-title-row"><div><h2>{activeCircle.name}</h2><p>Shared circle <span>·</span> {activeCircle.circle_members?.length ?? 0} members</p></div><span className="circle-total">{formatINR(sharedExpenseTotal)}</span></div><div className="circle-progress-label"><span>{sharedExpenseCount} shared expenses this month</span><span>{activeCircle.circle_members?.length ?? 0} members</span></div><div className="circle-card-bottom"><span className="circle-members">Open this circle to view balances and settlements.</span><Link className="circle-open" href="/circles" aria-label="View circles">{icon('arrow', 16)}</Link></div></> : <div className="empty-circle"><b>Your circles will live here.</b><span>Bring shared expenses into one clear view.</span><Link href="/circles">Create a circle {icon('arrow', 13)}</Link></div>}
            </section>
            <section className="nudge-card"><div className="nudge-icon">{icon('spark', 21)}</div><div><span className="eyebrow">A GENTLE NUDGE</span><p>{rows.length ? `Your ledger has ${rows.length} recorded transaction${rows.length === 1 ? '' : 's'} this month.` : 'Your ledger is ready when you are. Add your first transaction whenever you’re ready.'}</p></div><span className="nudge-flower">✳</span></section>
          </div>
          <footer className="page-footer"><span>Made for money that feels more human.</span><span><i /> All amounts in ₹ · Times in IST</span></footer>
        </div>
      </section>
    </main>
  );
}
