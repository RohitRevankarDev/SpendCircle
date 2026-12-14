'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, ArrowRight, ArrowRightLeft, Check, LoaderCircle, Plus, Search, Trash2, X } from 'lucide-react';
import { formatINR, parseRupees } from '@spendcircle/domain';

type Account = { id: string; name: string; type: string; institution: string | null; last4: string | null; opening_balance_paise: number | string; is_archived: boolean; balance: { confirmed_balance_paise: number | string; provisional_delta_paise: number | string } | null };
type Category = { id: string; name: string; kind: 'expense' | 'income' };
type Transaction = { id: string; type: string; amount_paise: number | string; account_id: string; to_account_id: string | null; direction: string | null; verification: string; category_id: string | null; merchant: string | null; note: string | null; occurred_on: string; occurred_at: string; is_commitment: boolean; reversed_at: string | null };
type Props = { accounts: Account[]; categories: Category[]; transactions: Transaction[] };
type Filter = 'all' | 'debited' | 'credited' | 'pending';
function checkedPaise(value: number | string) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new Error('A stored paise value is outside the safe integer range.');
  return parsed;
}

function isDebited(transaction: Transaction) {
  return transaction.type === 'expense' || (transaction.type === 'adjustment' && transaction.direction === 'out');
}
function isCredited(transaction: Transaction) {
  return transaction.type === 'income' || transaction.type === 'refund' || (transaction.type === 'adjustment' && transaction.direction === 'in');
}
function istDateKey(value: string) {
  const fields = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value)).map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}
function formatIstDate(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(Date.UTC(year, month - 1, day, 12)));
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
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [ledgerRows, setLedgerRows] = useState(transactions);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  useEffect(() => setLedgerRows(transactions), [transactions]);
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

  async function transactionAction(id: string, action: 'confirm' | 'delete') {
    setError(''); setActionBusyId(id);
    const previousRows = ledgerRows;
    setLedgerRows((rows) => rows.map((row) => row.id !== id ? row : action === 'confirm' ? { ...row, verification: 'confirmed' } : { ...row, reversed_at: new Date().toISOString() }));
    try { await api(action === 'confirm' ? `/api/v1/transactions/${id}/confirm` : `/api/v1/transactions/${id}`, action === 'confirm' ? 'POST' : 'DELETE'); router.refresh(); }
    catch (cause) { setLedgerRows(previousRows); setError(cause instanceof Error ? cause.message : 'Unable to update the transaction.'); }
    finally { setActionBusyId(null); }
  }

  async function archiveAccount(id: string, isArchived: boolean) {
    setError(''); setBusy(true);
    try { await api(`/api/v1/accounts/${id}`, 'PATCH', { isArchived }); router.refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update the account.'); }
    setBusy(false);
  }

  const activeAccounts = accounts.filter((account) => !account.is_archived);
  const selectedCategories = categories.filter((category) => category.kind === (kind === 'income' ? 'income' : 'expense'));
  const activeLedgerRows = ledgerRows.filter((transaction) => transaction.reversed_at === null);
  const totalDebited = activeLedgerRows.filter(isDebited).reduce((total, transaction) => total + checkedPaise(transaction.amount_paise), 0);
  const totalCredited = activeLedgerRows.filter(isCredited).reduce((total, transaction) => total + checkedPaise(transaction.amount_paise), 0);
  const netChange = totalCredited - totalDebited;
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filteredRows = activeLedgerRows.filter((transaction) => {
    if (filter === 'debited' && !isDebited(transaction)) return false;
    if (filter === 'credited' && !isCredited(transaction)) return false;
    if (filter === 'pending' && transaction.verification !== 'provisional') return false;
    if (!normalizedSearch) return true;
    const haystack = [transaction.merchant, transaction.note, transaction.type, transaction.occurred_on, categories.find((category) => category.id === transaction.category_id)?.name, accounts.find((account) => account.id === transaction.account_id)?.name].filter(Boolean).join(' ').toLocaleLowerCase();
    return haystack.includes(normalizedSearch);
  });
  const groupedRows = new Map<string, Transaction[]>();
  for (const transaction of filteredRows) {
    const date = istDateKey(transaction.occurred_at);
    groupedRows.set(date, [...(groupedRows.get(date) ?? []), transaction]);
  }

  return <div className="feature-grid">
    <section className="ledger-summary" aria-label="Ledger totals">
      <article className="ledger-stat"><span>Total Debited</span><b>{formatINR(totalDebited)}</b></article>
      <article className="ledger-stat"><span>Total Credited</span><b>{formatINR(totalCredited)}</b></article>
      <article className="ledger-stat"><span>Net Change</span><b className={netChange < 0 ? 'ledger-negative' : ''}>{netChange >= 0 ? '+' : '-'}{formatINR(Math.abs(netChange))}</b></article>
      <article className="ledger-stat"><span>Transaction Count</span><b>{activeLedgerRows.length}</b></article>
    </section>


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

    <section className="panel feature-panel ledger-list-panel"><div className="panel-heading"><div><p className="eyebrow">YOUR RECORDS</p><h2>Recent transactions</h2></div><span className="feature-count">{filteredRows.length}</span></div>
      <div className="ledger-tools">
        <label className="ledger-search"><Search size={15} /><input type="search" placeholder="Search merchant, note, or account" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <div className="ledger-filters" role="group" aria-label="Filter transactions">{([{ value: 'all', label: 'All' }, { value: 'debited', label: 'Debited' }, { value: 'credited', label: 'Credited' }, { value: 'pending', label: 'Pending Review' }] as const).map((option) => <button type="button" key={option.value} className={filter === option.value ? 'selected' : ''} aria-pressed={filter === option.value} onClick={() => setFilter(option.value)}>{option.label}</button>)}</div>
      </div>
      {activeLedgerRows.length === 0 ? <div className="inline-empty"><b>Your ledger starts here.</b><span>Transactions you add will stay available across visits.</span></div> : filteredRows.length === 0 ? <div className="inline-empty"><b>No matching transactions.</b><span>Try another search or filter.</span></div> : <div className="ledger-groups">{[...groupedRows.entries()].map(([date, rows]) => <section className="ledger-date-group" key={date}><h3>{formatIstDate(date)}</h3><div className="activity-list">{rows.map((transaction) => {
        const amountPaise = checkedPaise(transaction.amount_paise);
        const merchantName = transaction.merchant || transaction.note || transaction.type[0].toUpperCase() + transaction.type.slice(1);
        const pending = transaction.verification === 'provisional';
        const debited = isDebited(transaction);
        const credited = isCredited(transaction);
        const badgeLabel = debited ? 'DEBITED' : credited ? 'CREDITED' : 'TRANSFER';
        const badgeAmount = debited ? `-${formatINR(amountPaise)}` : credited ? `+${formatINR(amountPaise)}` : formatINR(amountPaise);
        const time = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(new Date(transaction.occurred_at));
        return <article className="transaction ledger-transaction" key={transaction.id}><div className="merchant-mark">{merchantName.slice(0, 2).toUpperCase()}</div><div className="transaction-main"><b>{merchantName}</b><span>{transaction.type} · {time}{transaction.note && transaction.merchant ? ` · ${transaction.note}` : ''}</span></div><div className="transaction-end"><b className={`ledger-amount-badge ${debited ? 'debit-badge' : credited ? 'credit-badge' : 'transfer-badge'}`}>{badgeLabel} {badgeAmount}</b><span>{pending ? 'Pending review' : transaction.verification}</span></div><div className="pending-actions">{pending && <button type="button" onClick={() => transactionAction(transaction.id, 'confirm')} disabled={actionBusyId !== null}><Check size={13} /> Confirm</button>}<button type="button" onClick={() => transactionAction(transaction.id, 'delete')} disabled={actionBusyId !== null}><Trash2 size={13} /> Delete</button></div></article>;
      })}</div></section>)}</div>}
      {error && <p className="auth-message error-message" role="alert">{error}</p>}
    </section>
  </div>;
}
