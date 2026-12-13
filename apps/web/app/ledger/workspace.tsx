'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, ArrowRight, ArrowRightLeft, Check, LoaderCircle, Plus, X } from 'lucide-react';
import { formatINR, parseRupees } from '@spendcircle/domain';

type Account = { id: string; name: string; type: string; institution: string | null; last4: string | null; opening_balance_paise: number | string; is_archived: boolean; balance: { confirmed_balance_paise: number | string; provisional_delta_paise: number | string } | null };
type Category = { id: string; name: string; kind: 'expense' | 'income' };
type Transaction = { id: string; type: string; amount_paise: number | string; account_id: string; to_account_id: string | null; direction: string | null; verification: string; category_id: string | null; merchant: string | null; note: string | null; occurred_on: string; occurred_at: string; is_commitment: boolean; reversed_at: string | null };
type Props = { accounts: Account[]; categories: Category[]; transactions: Transaction[] };
function checkedPaise(value: number | string) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new Error('A stored paise value is outside the safe integer range.');
  return parsed;
}

async function api(path: string, method: string, body?: unknown) {
  const response = await fetch(path, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error?.message ?? 'The request could not be completed.');
  return result;
}

export function LedgerWorkspace({ accounts, categories, transactions }: Props) {
  const router = useRouter();
  const [kind, setKind] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState(accounts.find((account) => !account.is_archived)?.id ?? '');
  const [toAccountId, setToAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountType, setAccountType] = useState('bank');
  const [openingBalance, setOpeningBalance] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!accountId) setAccountId(accounts.find((account) => !account.is_archived)?.id ?? '');
  }, [accountId, accounts]);

  async function submitTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      const payload = { type: kind, amountPaise: parseRupees(amount), accountId, ...(kind === 'transfer' ? { toAccountId } : { categoryId: categoryId || null }), merchant: merchant || undefined, note: note || undefined };
      await api('/api/v1/transactions', 'POST', payload);
      setAmount(''); setMerchant(''); setNote(''); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save the transaction.'); }
    setBusy(false);
  }

  async function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      await api('/api/v1/accounts', 'POST', { name: accountName, type: accountType, openingBalancePaise: openingBalance ? parseRupees(openingBalance) : 0 });
      setAccountName(''); setOpeningBalance(''); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to create the account.'); }
    setBusy(false);
  }

  async function transactionAction(id: string, action: 'confirm' | 'dismiss') {
    setError(''); setBusy(true);
    try { await api(`/api/v1/transactions/${id}/${action}`, 'POST'); router.refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update the transaction.'); }
    setBusy(false);
  }

  async function archiveAccount(id: string, isArchived: boolean) {
    setError(''); setBusy(true);
    try { await api(`/api/v1/accounts/${id}`, 'PATCH', { isArchived }); router.refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update the account.'); }
    setBusy(false);
  }

  const activeAccounts = accounts.filter((account) => !account.is_archived);
  const selectedCategories = categories.filter((category) => category.kind === (kind === 'income' ? 'income' : 'expense'));

  return <div className="feature-grid">
    <section className="panel feature-panel"><div className="panel-heading"><div><p className="eyebrow">ADD TO YOUR LEDGER</p><h2>Record a transaction</h2></div><span className="feature-icon">{kind === 'transfer' ? <ArrowRightLeft size={17} /> : <Plus size={17} />}</span></div>
      {activeAccounts.length === 0 ? <div className="inline-empty"><b>Start with an account.</b><span>Add an account below before recording transactions.</span></div> : <form className="feature-form" onSubmit={submitTransaction}>
        <div className="form-tabs">{(['expense', 'income', 'transfer'] as const).map((type) => <button type="button" className={kind === type ? 'selected' : ''} key={type} onClick={() => setKind(type)}>{type === 'expense' ? 'Expense' : type === 'income' ? 'Income' : 'Transfer'}</button>)}</div>
        <label>Amount in rupees<input inputMode="decimal" placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>
        <div className="form-columns"><label>{kind === 'transfer' ? 'From account' : 'Account'}<select value={accountId} onChange={(event) => setAccountId(event.target.value)} required>{activeAccounts.map((account) => <option value={account.id} key={account.id}>{account.name}</option>)}</select></label>{kind === 'transfer' ? <label>To account<select value={toAccountId} onChange={(event) => setToAccountId(event.target.value)} required><option value="">Choose account</option>{activeAccounts.filter((account) => account.id !== accountId).map((account) => <option value={account.id} key={account.id}>{account.name}</option>)}</select></label> : <label>Category<select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">Uncategorised</option>{selectedCategories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label>}</div>
        <div className="form-columns"><label>Merchant or source<input value={merchant} onChange={(event) => setMerchant(event.target.value)} maxLength={120} /></label><label>Note<input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} /></label></div>
        {error && <p className="auth-message error-message" role="alert">{error}</p>}
        <button className="auth-submit" disabled={busy}>{busy ? <LoaderCircle size={16} className="spin" /> : <>Save {kind} <ArrowRight size={15} /></>}</button>
      </form>}
    </section>

    <section className="panel feature-panel"><div className="panel-heading"><div><p className="eyebrow">YOUR MONEY, ACCOUNTED FOR</p><h2>Accounts</h2></div><span className="feature-icon"><Archive size={17} /></span></div>
      {accounts.length === 0 ? <p className="empty-category">Your first account will appear after you add it below.</p> : <div className="account-list">{accounts.map((account) => <article className={`account-row ${account.is_archived ? 'archived-row' : ''}`} key={account.id}><div className="account-mark">{account.name.trim().slice(0, 1).toUpperCase()}</div><div className="transaction-main"><b>{account.name}</b><span>{account.institution || account.type.replace('_', ' ')}{account.last4 ? ` · •• ${account.last4}` : ''}{account.is_archived ? ' · Archived' : ''}</span></div><div className="transaction-end"><b>{formatINR(checkedPaise(account.balance?.confirmed_balance_paise ?? account.opening_balance_paise))}</b><span>confirmed balance</span></div>{!account.is_archived && <button className="subtle-action" type="button" onClick={() => archiveAccount(account.id, true)} disabled={busy}>Archive</button>}</article>)}</div>}
      <form className="account-create-form" onSubmit={submitAccount}><label>Account name<input placeholder="A name you’ll recognise" value={accountName} onChange={(event) => setAccountName(event.target.value)} required maxLength={80} /></label><div className="form-columns"><label>Type<select value={accountType} onChange={(event) => setAccountType(event.target.value)}><option value="bank">Bank</option><option value="cash">Cash</option><option value="wallet">Wallet</option><option value="credit_card">Credit card</option><option value="investment">Investment</option><option value="other">Other</option></select></label><label>Opening balance<input inputMode="decimal" placeholder="0" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} /></label></div><button className="secondary-submit" disabled={busy}>{busy ? <LoaderCircle size={15} className="spin" /> : <><Plus size={15} /> Add account</>}</button></form>
    </section>

    <section className="panel feature-panel ledger-list-panel"><div className="panel-heading"><div><p className="eyebrow">YOUR RECORDS</p><h2>Recent transactions</h2></div><span className="feature-count">{transactions.length}</span></div>
      {transactions.length === 0 ? <div className="inline-empty"><b>Your ledger starts here.</b><span>Transactions you add will stay available across visits.</span></div> : <div className="activity-list">{transactions.map((transaction) => { const amountPaise = checkedPaise(transaction.amount_paise); const merchantName = transaction.merchant || transaction.note || transaction.type[0].toUpperCase() + transaction.type.slice(1); const pending = transaction.verification === 'provisional' && transaction.reversed_at === null; return <article className="transaction ledger-transaction" key={transaction.id}><div className="merchant-mark">{merchantName.slice(0, 2).toUpperCase()}</div><div className="transaction-main"><b>{merchantName}</b><span>{transaction.type} · {transaction.occurred_on}{transaction.note && transaction.merchant ? ` · ${transaction.note}` : ''}</span></div><div className="transaction-end"><b>{transaction.type === 'expense' ? '−' : transaction.type === 'transfer' ? '↔ ' : '+'}{formatINR(amountPaise)}</b><span>{transaction.verification}{transaction.reversed_at ? ' · reversed' : ''}</span></div>{pending && <div className="pending-actions"><button type="button" onClick={() => transactionAction(transaction.id, 'confirm')} disabled={busy}><Check size={13} /> Confirm</button><button type="button" onClick={() => transactionAction(transaction.id, 'dismiss')} disabled={busy}><X size={13} /> Dismiss</button></div>}</article>; })}</div>}
      {error && <p className="auth-message error-message" role="alert">{error}</p>}
    </section>
  </div>;
}
