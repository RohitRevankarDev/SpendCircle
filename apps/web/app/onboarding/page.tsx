'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, LoaderCircle, Sparkles } from 'lucide-react';
import { parseRupees } from '@spendcircle/domain';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { getFirebaseAuth, getFirestoreDb } from '../../lib/firebase';

type AmountField = 'monthlyIncome' | 'fixedExpenses' | 'savingsGoal' | 'otherCommitments' | 'openingBalance';

export default function OnboardingPage() {
  const router = useRouter();
  const [values, setValues] = useState<Record<AmountField, string>>({ monthlyIncome: '', fixedExpenses: '', savingsGoal: '', otherCommitments: '', openingBalance: '' });
  const [accountName, setAccountName] = useState('');
  const [accountType, setAccountType] = useState('bank');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function setAmount(field: AmountField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const paise = (field: AmountField, required = true) => {
        const value = values[field].trim();
        return value === '' && !required ? 0 : parseRupees(value);
      };
      const user = getFirebaseAuth().currentUser;
      if (!user) throw new Error('Your session expired. Sign in and try again.');
      const db = getFirestoreDb();
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', user.uid), {
        email: user.email, full_name: user.displayName || user.email?.split('@')[0] || 'User',
        monthly_income_paise: paise('monthlyIncome'), fixed_expenses_paise: paise('fixedExpenses', false),
        savings_allocation_paise: paise('savingsGoal', false), other_commitments_paise: paise('otherCommitments', false),
        onboarding_completed: true, updated_at: serverTimestamp(),
      }, { merge: true });
      batch.set(doc(collection(db, 'users', user.uid, 'accounts')), {
        name: accountName, type: accountType, opening_balance_paise: paise('openingBalance', false), is_active: true, created_at: serverTimestamp(),
      });
      await batch.commit();
      router.replace('/');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We couldn’t save your setup. Please try again.');
      setBusy(false);
    }
  }

  const moneyField = (field: AmountField, label: string, required = false) => (
    <label className="onboarding-field" htmlFor={field} key={field}><span>{label}{required && <i> · required</i>}</span><div><b>₹</b><input id={field} inputMode="decimal" placeholder="0" value={values[field]} onChange={(event) => setAmount(field, event.target.value)} required={required} /></div></label>
  );

  return (
    <main className="onboarding-page">
      <a className="auth-brand" href="/login" aria-label="SpendCircle"><span className="brand-mark"><span /></span><span className="brand-word">spend<span>circle</span></span></a>
      <section className="onboarding-card">
        <div className="onboarding-icon"><Sparkles size={19} /></div>
        <p className="eyebrow">LET&apos;S MAKE IT YOURS</p>
        <h1>A fresh start,<br /><em>at your pace.</em></h1>
        <p className="onboarding-intro">A few details help us make your daily money view feel like yours. You can change them any time.</p>
        <form onSubmit={submit}>
          <fieldset><legend>Your monthly plan <span>All amounts in rupees</span></legend><div className="onboarding-fields">{moneyField('monthlyIncome', 'Monthly income', true)}{moneyField('fixedExpenses', 'Fixed expenses')}{moneyField('savingsGoal', 'Savings goal')}{moneyField('otherCommitments', 'Other commitments')}</div></fieldset>
          <fieldset><legend>Your first account <span>You can add more later</span></legend><div className="onboarding-fields account-fields"><label className="onboarding-field account-name" htmlFor="accountName"><span>Account name · required</span><div><input id="accountName" placeholder="A name you’ll recognise" value={accountName} onChange={(event) => setAccountName(event.target.value)} required maxLength={80} /></div></label><label className="onboarding-field" htmlFor="accountType"><span>Type</span><div><select id="accountType" value={accountType} onChange={(event) => setAccountType(event.target.value)}><option value="bank">Bank</option><option value="cash">Cash</option><option value="wallet">Wallet</option><option value="credit_card">Credit card</option><option value="investment">Investment</option><option value="other">Other</option></select></div></label>{moneyField('openingBalance', 'Opening balance')}</div></fieldset>
          {error && <p className="auth-message error-message" role="alert">{error}</p>}
          <button className="auth-submit onboarding-submit" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <>Save and continue <ArrowRight size={16} /></>}</button>
        </form>
        <p className="auth-legal">Your entries are stored privately in your account. SpendCircle never connects to your bank.</p>
      </section>
    </main>
  );
}
