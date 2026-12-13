'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, CirclePlus, LoaderCircle, UsersRound } from 'lucide-react';
import { formatINR, netBalances, parseRupees, simplifyDebts, sumPaise, type SharedExpense, type Settlement } from '@spendcircle/domain';

type Circle = { id: string; name: string; owner_id: string; created_at: string };
type Member = { user_id: string; display_name: string | null; avatar_url: string | null };
type Expense = { id: string; paid_by: string; amount_paise: number | string; description: string; expense_date: string; split_method: string; expense_splits: { user_id: string; amount_paise: number | string }[] };
type CircleSettlement = { id: string; from_user: string; to_user: string; amount_paise: number | string; settled_on: string; note: string | null };
type Detail = { circle: Circle; members: Member[]; expenses: Expense[]; settlements: CircleSettlement[] };

function checkedPaise(value: number | string) { const parsed = Number(value); if (!Number.isSafeInteger(parsed)) throw new Error('A stored paise value is outside the safe integer range.'); return parsed; }
function istToday() { const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()); const values = Object.fromEntries(parts.map((part) => [part.type, part.value])); return `${values.year}-${values.month}-${values.day}`; }
async function requestApi(path: string, method: string, body?: unknown) { const response = await fetch(path, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); const result = await response.json(); if (!response.ok) throw new Error(result?.error?.message ?? 'The request could not be completed.'); return result; }

export function CirclesWorkspace({ initialCircles, currentUserId }: { initialCircles: Circle[]; currentUserId: string }) {
  const router = useRouter();
  const [circles, setCircles] = useState(initialCircles);
  const [circleId, setCircleId] = useState(initialCircles[0]?.id ?? '');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState(currentUserId);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [fromUser, setFromUser] = useState('');
  const [toUser, setToUser] = useState('');
  const [settlementAmount, setSettlementAmount] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteUrl, setInviteUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function loadCircle(id: string) {
    if (!id) { setDetail(null); return; }
    const next = await requestApi(`/api/v1/circles/${id}`, 'GET') as Detail;
    setDetail(next);
    setMemberIds(next.members.map((member) => member.user_id));
    setPaidBy(next.members.some((member) => member.user_id === currentUserId) ? currentUserId : (next.members[0]?.user_id ?? ''));
    setFromUser(currentUserId);
    setToUser(next.members.find((member) => member.user_id !== currentUserId)?.user_id ?? '');
  }

  useEffect(() => { void loadCircle(circleId).catch((cause) => setError(cause instanceof Error ? cause.message : 'Unable to load circle.')); }, [circleId]);

  const memberNames = useMemo(() => new Map((detail?.members ?? []).map((member) => [member.user_id, member.user_id === currentUserId ? 'You' : member.display_name || 'Circle member'])), [detail?.members, currentUserId]);
  const debtPlan = useMemo(() => {
    if (!detail) return [];
    try {
      const expenses: SharedExpense[] = detail.expenses.map((expense) => ({ paidBy: expense.paid_by, amountPaise: checkedPaise(expense.amount_paise), splits: expense.expense_splits.map((share) => ({ userId: share.user_id, amountPaise: checkedPaise(share.amount_paise) })) }));
      const settlements: Settlement[] = detail.settlements.map((item) => ({ from: item.from_user, to: item.to_user, amountPaise: checkedPaise(item.amount_paise) }));
      return simplifyDebts(netBalances(expenses, settlements));
    } catch { return []; }
  }, [detail]);

  async function createCircle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try { const result = await requestApi('/api/v1/circles', 'POST', { name }) as { circle: Circle }; const nextCircles = [result.circle, ...circles]; setCircles(nextCircles); setCircleId(result.circle.id); setName(''); router.refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to create circle.'); }
    setBusy(false);
  }

  async function addExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!detail) return; setBusy(true); setError('');
    try { await requestApi(`/api/v1/circles/${detail.circle.id}/expenses`, 'POST', { paidBy, amountPaise: parseRupees(amount), description, expenseDate: istToday(), split: { method: 'equal', memberIds } }); await loadCircle(detail.circle.id); setAmount(''); setDescription(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to add shared expense.'); }
    setBusy(false);
  }

  async function addSettlement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!detail) return; setBusy(true); setError('');
    try { await requestApi(`/api/v1/circles/${detail.circle.id}/settlements`, 'POST', { fromUser, toUser, amountPaise: parseRupees(settlementAmount), settledOn: istToday() }); await loadCircle(detail.circle.id); setSettlementAmount(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to record settlement.'); }
    setBusy(false);
  }

  async function inviteMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!detail) return; setBusy(true); setError(''); setInviteUrl('');
    try { const result = await requestApi(`/api/v1/circles/${detail.circle.id}/invitations`, 'POST', { email: inviteEmail }) as { inviteUrl: string }; setInviteUrl(result.inviteUrl); setInviteEmail(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to create invitation.'); }
    setBusy(false);
  }

  return <div className="feature-grid circles-grid">
    <section className="panel feature-panel"><div className="panel-heading"><div><p className="eyebrow">SHARED EXPENSES, CLEARER</p><h2>Your circles</h2></div><span className="feature-icon"><UsersRound size={17} /></span></div>
      {circles.length > 0 && <label className="circle-select-label">Choose a circle<select value={circleId} onChange={(event) => setCircleId(event.target.value)}>{circles.map((circle) => <option key={circle.id} value={circle.id}>{circle.name}</option>)}</select></label>}
      {!detail ? <div className="inline-empty"><b>Start a circle for shared plans.</b><span>Create one to bring shared expenses into a single view.</span></div> : <><div className="circle-detail-title"><div><b>{detail.circle.name}</b><span>{detail.members.length} members · shared expenses this month</span></div><strong>{formatINR(sumPaise(detail.expenses.map((expense) => checkedPaise(expense.amount_paise))))}</strong></div><div className="circle-member-list">{detail.members.map((member, index) => <span className="circle-member-chip" key={member.user_id}><i className={`member-avatar ${['avatar-lilac', 'avatar-blue', 'avatar-peach'][index % 3]}`}>{(member.display_name || (member.user_id === currentUserId ? 'Y' : 'M')).slice(0, 1).toUpperCase()}</i>{memberNames.get(member.user_id)}</span>)}</div>
        <form className="circle-invite-form" onSubmit={inviteMember}><label>Invite someone by email<input type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} required placeholder="Their sign-in email" /></label><button className="secondary-submit" disabled={busy}>Create invite link</button>{inviteUrl && <div className="invite-link-box"><span>Share this one-time link with the invited person:</span><a href={inviteUrl}>{inviteUrl}</a></div>}</form>
        <div className="balance-section"><p className="eyebrow">SUGGESTED SETTLEMENTS</p>{debtPlan.length === 0 ? <p className="empty-category">Everyone is settled up based on the current records.</p> : debtPlan.map((debt, index) => <div className="debt-row" key={`${debt.from}-${debt.to}-${index}`}><span>{memberNames.get(debt.from) ?? 'Circle member'} pays {memberNames.get(debt.to) ?? 'Circle member'}</span><b>{formatINR(debt.amountPaise)}</b></div>)}</div>
      </>}
      <form className="account-create-form circle-create-form" onSubmit={createCircle}><label>Create a circle<input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required placeholder="Choose a name for your circle" /></label><button className="secondary-submit" disabled={busy}>{busy ? <LoaderCircle size={15} className="spin" /> : <><CirclePlus size={15} /> Create circle</>}</button></form>
    </section>

    <section className="panel feature-panel"><div className="panel-heading"><div><p className="eyebrow">A SHARED MOMENT</p><h2>Add an expense</h2></div><span className="feature-icon"><CirclePlus size={17} /></span></div>
      {!detail || detail.members.length === 0 ? <div className="inline-empty"><b>Choose a circle with members.</b><span>Shared expenses are saved only to a circle you belong to.</span></div> : <form className="feature-form" onSubmit={addExpense}><label>Description<input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={120} required placeholder="What was it for?" /></label><label>Amount in rupees<input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="0.00" required /></label><label>Paid by<select value={paidBy} onChange={(event) => setPaidBy(event.target.value)}>{detail.members.map((member) => <option value={member.user_id} key={member.user_id}>{memberNames.get(member.user_id)}</option>)}</select></label><fieldset className="member-picker"><legend>Split equally between</legend>{detail.members.map((member) => <label key={member.user_id}><input type="checkbox" checked={memberIds.includes(member.user_id)} onChange={(event) => setMemberIds((ids) => event.target.checked ? [...ids, member.user_id] : ids.filter((id) => id !== member.user_id))} />{memberNames.get(member.user_id)}</label>)}</fieldset><button className="auth-submit" disabled={busy || memberIds.length === 0}>{busy ? <LoaderCircle size={16} className="spin" /> : <>Add shared expense <ArrowRight size={15} /></>}</button></form>}
    </section>

    <section className="panel feature-panel"><div className="panel-heading"><div><p className="eyebrow">CLOSE THE LOOP</p><h2>Record a settlement</h2></div><span className="feature-icon"><ArrowRight size={17} /></span></div>
      {!detail || detail.members.length < 2 ? <div className="inline-empty"><b>Settlement options appear with two or more members.</b><span>Record payments made outside SpendCircle here.</span></div> : <form className="feature-form" onSubmit={addSettlement}><div className="form-columns"><label>Paid by<select value={fromUser} onChange={(event) => setFromUser(event.target.value)}>{detail.members.map((member) => <option key={member.user_id} value={member.user_id}>{memberNames.get(member.user_id)}</option>)}</select></label><label>Paid to<select value={toUser} onChange={(event) => setToUser(event.target.value)}>{detail.members.filter((member) => member.user_id !== fromUser).map((member) => <option key={member.user_id} value={member.user_id}>{memberNames.get(member.user_id)}</option>)}</select></label></div><label>Amount in rupees<input value={settlementAmount} onChange={(event) => setSettlementAmount(event.target.value)} inputMode="decimal" placeholder="0.00" required /></label><button className="auth-submit" disabled={busy || fromUser === toUser}>{busy ? <LoaderCircle size={16} className="spin" /> : <>Record settlement <ArrowRight size={15} /></>}</button></form>}
    </section>

    <section className="panel feature-panel"><div className="panel-heading"><div><p className="eyebrow">RECENT SHARED RECORDS</p><h2>Circle activity</h2></div><span className="feature-count">{detail?.expenses.length ?? 0}</span></div>{!detail || detail.expenses.length === 0 ? <div className="inline-empty"><b>No shared expenses recorded.</b><span>Expenses will appear here after a circle member adds them.</span></div> : <div className="activity-list">{detail.expenses.map((expense) => <article className="transaction" key={expense.id}><div className="merchant-mark">{expense.description.slice(0, 1).toUpperCase()}</div><div className="transaction-main"><b>{expense.description}</b><span>Paid by {memberNames.get(expense.paid_by) ?? 'Circle member'} · {expense.expense_date}</span></div><div className="transaction-end"><b>{formatINR(checkedPaise(expense.amount_paise))}</b><span>{expense.split_method} split</span></div></article>)}</div>}</section>
    {error && <p className="auth-message error-message circle-error" role="alert">{error}</p>}
  </div>;
}
