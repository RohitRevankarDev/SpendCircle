'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Check, LoaderCircle, Save } from 'lucide-react';
import { formatINR, parseRupees } from '@spendcircle/domain';

type Profile = { display_name: string | null; avatar_url: string | null; monthly_income_paise: number | string | null; fixed_expenses_paise: number | string; savings_allocation_paise: number | string; other_commitments_paise: number | string } | null;
type Account = { id: string; name: string; type: string; is_archived: boolean };
function rupeesInput(value: number | string | null) {
  if (value === null) return '';
  if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new Error('A stored paise value is outside the safe integer range.');
  const paise = BigInt(value);
  if (paise > BigInt(Number.MAX_SAFE_INTEGER) || paise < BigInt(Number.MIN_SAFE_INTEGER)) throw new Error('A stored paise value is outside the safe integer range.');
  const sign = paise < 0n ? '-' : '';
  const absolute = paise < 0n ? -paise : paise;
  return `${sign}${absolute / 100n}.${(absolute % 100n).toString().padStart(2, '0')}`;
}
function checkedPaise(value: number | string) { if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new Error('A stored paise value is outside the safe integer range.'); const parsed = BigInt(value); if (parsed > BigInt(Number.MAX_SAFE_INTEGER) || parsed < BigInt(Number.MIN_SAFE_INTEGER)) throw new Error('A stored paise value is outside the safe integer range.'); return Number(parsed); }

export function SettingsWorkspace({ email, profile, accounts }: { email: string; profile: Profile; accounts: Account[] }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [income, setIncome] = useState(rupeesInput(profile?.monthly_income_paise ?? null));
  const [fixed, setFixed] = useState(rupeesInput(profile?.fixed_expenses_paise ?? 0));
  const [savings, setSavings] = useState(rupeesInput(profile?.savings_allocation_paise ?? 0));
  const [commitments, setCommitments] = useState(rupeesInput(profile?.other_commitments_paise ?? 0));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/v1/profile', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ displayName: displayName || undefined, monthlyIncomePaise: parseRupees(income), fixedExpensesPaise: parseRupees(fixed), savingsAllocationPaise: parseRupees(savings), otherCommitmentsPaise: parseRupees(commitments) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error?.message ?? 'Unable to save settings.');
      setMessage('Your plan is up to date.'); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save settings.'); }
    setBusy(false);
  }

  return <div className="feature-grid settings-grid">
    <section className="panel feature-panel"><div className="panel-heading"><div><p className="eyebrow">YOUR PROFILE</p><h2>Account details</h2></div><span className="feature-icon"><Check size={17} /></span></div><div className="profile-details"><span>Email address</span><b>{email}</b><span>Display name</span><b>{profile?.display_name || 'Not set'}</b></div>
    </section>
    <section className="panel feature-panel"><div className="panel-heading"><div><p className="eyebrow">YOUR MONTHLY PLAN</p><h2>Change the numbers</h2></div><span className="feature-icon"><Save size={17} /></span></div>
      <form className="feature-form settings-form" onSubmit={save}><label>Display name<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={80} /></label><label>Monthly income in rupees<input inputMode="decimal" value={income} onChange={(event) => setIncome(event.target.value)} required /></label><div className="form-columns"><label>Fixed expenses<input inputMode="decimal" value={fixed} onChange={(event) => setFixed(event.target.value)} required /></label><label>Savings goal<input inputMode="decimal" value={savings} onChange={(event) => setSavings(event.target.value)} required /></label></div><label>Other commitments<input inputMode="decimal" value={commitments} onChange={(event) => setCommitments(event.target.value)} required /></label>{error && <p className="auth-message error-message" role="alert">{error}</p>}{message && <p className="auth-message notice-message" role="status">{message}</p>}<button className="auth-submit" disabled={busy}>{busy ? <LoaderCircle size={16} className="spin" /> : <>Save settings <Save size={15} /></>}</button></form>
    </section>
    <section className="panel feature-panel settings-accounts"><div className="panel-heading"><div><p className="eyebrow">CONNECTED BY YOU</p><h2>Your accounts</h2></div><span className="feature-count">{accounts.length}</span></div>{accounts.length === 0 ? <div className="inline-empty"><b>No accounts yet.</b><span>Add an account from the Ledger page.</span></div> : <div className="account-list">{accounts.map((account) => <article className="account-row" key={account.id}><div className="account-mark">{account.name.slice(0, 1).toUpperCase()}</div><div className="transaction-main"><b>{account.name}</b><span>{account.type.replace('_', ' ')}{account.is_archived ? ' · Archived' : ''}</span></div></article>)}</div>}
      {profile?.monthly_income_paise !== null && profile?.monthly_income_paise !== undefined && <p className="settings-plan-summary">Current monthly income: <b>{formatINR(checkedPaise(profile.monthly_income_paise))}</b></p>}
    </section>
  </div>;
}
