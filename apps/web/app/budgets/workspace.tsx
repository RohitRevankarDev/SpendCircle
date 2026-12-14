'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, LoaderCircle, Plus } from 'lucide-react';
import { formatINR, parseRupees } from '@spendcircle/domain';

type Budget = { id: string; name: string; period_type: 'weekly' | 'monthly'; category_id: string | null; limit_paise: number | string; is_active: boolean; spentPaise: number; budget_alerts: { threshold_percent: number; is_enabled: boolean }[] };
type Category = { id: string; name: string };
function checkedPaise(value: number | string) { const parsed = Number(value); if (!Number.isSafeInteger(parsed)) throw new Error('A stored paise value is outside the safe integer range.'); return parsed; }

export function BudgetsWorkspace({ budgets, categories, plan }: { budgets: Budget[]; categories: Category[]; plan: { income: number; fixed: number; savings: number; commitments: number; spent: number } }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [periodType, setPeriodType] = useState<'weekly' | 'monthly'>('monthly');
  const [categoryId, setCategoryId] = useState('');
  const [limit, setLimit] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [income, setIncome] = useState((plan.income / 100).toFixed(2));
  const [fixed, setFixed] = useState((plan.fixed / 100).toFixed(2));
  const [savings, setSavings] = useState((plan.savings / 100).toFixed(2));
  const [planError, setPlanError] = useState('');
  const [planMessage, setPlanMessage] = useState('');
  const [localPlan, setLocalPlan] = useState(plan);
  useEffect(() => {
    setIncome((plan.income / 100).toFixed(2));
    setFixed((plan.fixed / 100).toFixed(2));
    setSavings((plan.savings / 100).toFixed(2));
    setLocalPlan(plan);
  }, [plan]);
  async function savePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setPlanError(''); setPlanMessage('');
    try {
      const response = await fetch('/api/v1/profile', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ monthlyIncomePaise: parseRupees(income), fixedExpensesPaise: parseRupees(fixed), savingsAllocationPaise: parseRupees(savings) }) });
      const result = await response.json(); if (!response.ok) throw new Error(result?.error?.message ?? 'Unable to update your monthly plan.');
      const next = { ...localPlan, income: parseRupees(income), fixed: parseRupees(fixed), savings: parseRupees(savings) }; setLocalPlan(next); setPlanMessage('Monthly plan updated.'); router.refresh();
    } catch (cause) { setPlanError(cause instanceof Error ? cause.message : 'Unable to update your monthly plan.'); }
    setBusy(false);
  }
  const istDateParts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((part) => [part.type, part.value]));
  const daysInMonth = new Date(Date.UTC(Number(istDateParts.year), Number(istDateParts.month), 0)).getUTCDate();
  const daysLeft = Math.max(1, daysInMonth - Number(istDateParts.day) + 1);
  const flexible = Math.max(0, localPlan.income - localPlan.fixed - localPlan.savings - localPlan.commitments);
  const remainingFlexible = Math.max(0, flexible - localPlan.spent);
  const dailyGuide = Math.floor(remainingFlexible / daysLeft);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/v1/budgets', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, periodType, categoryId: categoryId || null, limitPaise: parseRupees(limit) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error?.message ?? 'Unable to create this budget.');
      setName(''); setLimit(''); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to create this budget.'); }
    setBusy(false);
  }

  return <div className="feature-grid budgets-grid">
    <section className="panel feature-panel" aria-labelledby="monthly-plan-title"><div className="panel-heading"><div><p className="eyebrow">YOUR MONTHLY PLAN</p><h2 id="monthly-plan-title">Edit Monthly Plan</h2></div><b>{formatINR(dailyGuide)} daily guide</b></div><p>Flexible pool {formatINR(flexible)} after fixed bills, savings, and commitments. {formatINR(remainingFlexible)} remains across {daysLeft} days.</p><form className="feature-form" onSubmit={savePlan}><div className="form-columns"><label>Monthly income<input inputMode="decimal" value={income} onChange={(event) => setIncome(event.target.value)} required /></label><label>Fixed expenses<input inputMode="decimal" value={fixed} onChange={(event) => setFixed(event.target.value)} required /></label></div><label>Savings allocation<input inputMode="decimal" value={savings} onChange={(event) => setSavings(event.target.value)} required /></label>{planError && <p className="auth-message error-message">{planError}</p>}{planMessage && <p className="auth-message notice-message">{planMessage}</p>}<button className="secondary-submit" disabled={busy}>{busy ? <LoaderCircle size={15} className="spin" /> : 'Save monthly plan'}</button></form></section>
    <section className="panel feature-panel"><div className="panel-heading"><div><p className="eyebrow">SET A SOFT BOUNDARY</p><h2>Create a budget</h2></div><span className="feature-icon"><Plus size={17} /></span></div>
      <form className="feature-form" onSubmit={submit}><label>Budget name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required placeholder="What would you like to keep in view?" /></label><div className="form-columns"><label>Time period<select value={periodType} onChange={(event) => setPeriodType(event.target.value as 'weekly' | 'monthly')}><option value="monthly">Monthly</option><option value="weekly">Weekly</option></select></label><label>Category<select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">Overall spending</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label></div><label>Limit in rupees<input inputMode="decimal" value={limit} onChange={(event) => setLimit(event.target.value)} placeholder="0.00" required /></label>{error && <p className="auth-message error-message" role="alert">{error}</p>}<button className="auth-submit" disabled={busy}>{busy ? <LoaderCircle size={16} className="spin" /> : <>Save budget <ArrowRight size={15} /></>}</button></form>
    </section>
    <section className="panel feature-panel"><div className="panel-heading"><div><p className="eyebrow">YOUR CURRENT GUIDES</p><h2>Active budgets</h2></div><span className="feature-count">{budgets.length}</span></div>
      {budgets.length === 0 ? <div className="inline-empty"><b>No budgets yet.</b><span>Start with one category or keep an overall monthly guide.</span></div> : <div className="budget-list">{budgets.map((budget) => { const limitPaise = checkedPaise(budget.limit_paise); const width = limitPaise > 0 ? Math.min(100, (budget.spentPaise / limitPaise) * 100) : 0; return <article className="budget-row" key={budget.id}><div className="budget-mark">{(categories.find((category) => category.id === budget.category_id)?.name ?? budget.name).slice(0, 1).toUpperCase()}</div><div className="transaction-main"><b>{budget.name}</b><span>{budget.category_id ? categories.find((category) => category.id === budget.category_id)?.name ?? 'Category' : 'Overall spending'} · {budget.period_type}</span><div className="budget-meter"><span style={{ width: `${width}%` }} /></div><small>{formatINR(budget.spentPaise)} spent · Alerts at {budget.budget_alerts.filter((alert) => alert.is_enabled).map((alert) => `${alert.threshold_percent}%`).join(', ') || 'none'}</small></div><div className="transaction-end"><b>{formatINR(limitPaise)}</b><span>limit</span></div></article>; })}</div>}
    </section>
    <div className="nudge-card budget-note"><div className="nudge-icon"><span>✳</span></div><div><span className="eyebrow">ROOM TO ADJUST</span><p>Your budget is a guide you control. You can change or pause it whenever your plans change.</p></div></div>
  </div>;
}
