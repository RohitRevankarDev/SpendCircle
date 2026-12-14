'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, X } from 'lucide-react';
import { parseRupees } from '@spendcircle/domain';

type Option = { id: string; name: string; kind?: string };
export function QuickAdd({ accounts, categories, today }: { accounts: Option[]; categories: Option[]; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [date, setDate] = useState(`${today}T12:00`);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/v1/transactions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type, amountPaise: parseRupees(amount), accountId, categoryId: categoryId || null, merchant: merchant.trim() || undefined, note: `Payment mode: ${paymentMode}`, occurredAt: `${date}:00+05:30` }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error?.message ?? 'Could not save this transaction.');
      setOpen(false); setAmount(''); setMerchant(''); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save this transaction.'); }
    finally { setBusy(false); }
  }

  return <>
    <button className="auth-submit quick-add-trigger" type="button" onClick={() => setOpen(true)}><Plus size={16} /> Log Debit / Credit</button>
    {open && <div className="quick-add-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}><section className="quick-add-modal panel" role="dialog" aria-modal="true" aria-labelledby="quick-add-title"><div className="panel-heading"><div><p className="eyebrow">QUICK ENTRY</p><h2 id="quick-add-title">Log money in or out</h2></div><button className="icon-button" type="button" onClick={() => setOpen(false)} aria-label="Close"><X size={18} /></button></div>
      {accounts.length === 0 ? <p className="auth-message notice-message">Add an account in Ledger before recording a transaction.</p> : <form className="feature-form" onSubmit={submit}>
        <div className="form-tabs">{(['expense', 'income'] as const).map((value) => <button key={value} type="button" className={type === value ? 'selected' : ''} onClick={() => setType(value)}>{value === 'expense' ? 'Expense · Debited' : 'Income · Credited'}</button>)}</div>
        <label>Amount in rupees<div className="quick-add-amount-wrap"><span aria-hidden="true">₹</span><input inputMode="decimal" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required aria-label="Amount in rupees" /></div></label>
        <label>Merchant or title<input value={merchant} onChange={(event) => setMerchant(event.target.value)} maxLength={120} /></label>
        <div className="form-columns"><label>Category<select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">Uncategorised</option>{categories.filter((item) => !item.kind || item.kind === type).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Account<select value={accountId} onChange={(event) => setAccountId(event.target.value)} required>{accounts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
        <div className="form-columns"><label>Payment mode<select value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)}>{['UPI', 'Cash', 'Card', 'Bank Transfer'].map((mode) => <option key={mode}>{mode}</option>)}</select></label><label>Date and time (IST)<input type="datetime-local" value={date} onChange={(event) => setDate(event.target.value)} required /></label></div>
        {error && <p className="auth-message error-message" role="alert">{error}</p>}<button className="auth-submit" disabled={busy}>{busy ? 'Saving…' : 'Save transaction'}</button>
      </form>}</section></div>}
  </>;
}
