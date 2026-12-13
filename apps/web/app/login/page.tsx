'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Eye, EyeOff, LoaderCircle, Mail, LockKeyhole, Sparkles } from 'lucide-react';
import { GoogleAuthProvider, createUserWithEmailAndPassword, signInWithEmailAndPassword, signInWithPopup } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getFirebaseAuth, getFirestoreDb } from '../../lib/firebase';

type Mode = 'signin' | 'signup';
const supabaseConfigured = Boolean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY && process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID && process.env.NEXT_PUBLIC_FIREBASE_APP_ID);

function safeNext(value: string | null) {
  return value?.startsWith('/') && !value.startsWith('//') && !value.startsWith('/auth/') && !value.startsWith('/login') ? value : '/';
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function continueWithGoogle() {
    if (!supabaseConfigured) { setError('Add your Firebase web app configuration to apps/web/.env.local to enable sign-in.'); return; }
    setBusy(true);
    setError('');
    try {
      const result = await signInWithPopup(getFirebaseAuth(), new GoogleAuthProvider());
      await setDoc(doc(getFirestoreDb(), 'users', result.user.uid), { email: result.user.email, full_name: result.user.displayName, updated_at: serverTimestamp() }, { merge: true });
      router.replace(safeNext(new URLSearchParams(window.location.search).get('next')));
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Google sign-in failed.'); setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabaseConfigured) { setError('Add your Firebase web app configuration to apps/web/.env.local to enable sign-in.'); return; }
    setBusy(true);
    setError('');
    setNotice('');
    const result = await (mode === 'signin'
      ? signInWithEmailAndPassword(getFirebaseAuth(), email, password)
      : createUserWithEmailAndPassword(getFirebaseAuth(), email, password))
      .then((credential) => ({ error: null, data: { session: credential } }))
      .catch((authError: Error) => ({ error: authError, data: { session: null } }));

    if (result.error) {
      setError(result.error.message);
      setBusy(false);
      return;
    }

    if (mode === 'signup' && result.data.session) {
      await setDoc(doc(getFirestoreDb(), 'users', result.data.session.user.uid), { email, full_name: email.split('@')[0] || 'User', monthly_income_paise: 0, fixed_expenses_paise: 0, savings_allocation_paise: 0, other_commitments_paise: 0, onboarding_completed: false, created_at: serverTimestamp(), updated_at: serverTimestamp() });
    }
    if (mode === 'signup' && !result.data.session) {
      setNotice('Check your inbox for a confirmation link. We’ll bring you back here to finish setting up your space.');
      setBusy(false);
      return;
    }

    router.replace(safeNext(new URLSearchParams(window.location.search).get('next')));
    router.refresh();
  }

  return (
    <main className="auth-page">
      <div className="auth-grain" aria-hidden="true" />
      <a className="auth-brand" href="/login" aria-label="SpendCircle home"><span className="brand-mark"><span /></span><span className="brand-word">spend<span>circle</span></span></a>
      <div className="auth-layout">
        <section className="auth-story" aria-label="About SpendCircle">
          <div className="story-orbit story-orbit-a" /><div className="story-orbit story-orbit-b" /><div className="story-orbit story-orbit-c" />
          <span className="story-spark story-spark-a">✳</span><span className="story-spark story-spark-b">✦</span>
          <div className="story-copy"><div className="story-chip"><Sparkles size={14} /> A softer way to see your money</div><h1>Make room for<br />what <em>matters.</em></h1><p>One clear view of your daily money, your shared plans, and the life you&apos;re building.</p><div className="story-rule"><span /><span /><span /></div><small>YOUR MONEY, IN RHYTHM</small></div>
          <div className="story-bottom"><span>Thoughtful money tools for everyday life.</span><span>Made for India <i>·</i> Built around you</span></div>
        </section>

        <section className="auth-form-side" aria-labelledby="auth-title">
          <div className="auth-card">
            <p className="eyebrow">YOUR SPACE, YOUR PACE</p>
            <h2 id="auth-title">{mode === 'signin' ? 'Welcome back.' : 'Start your space.'}</h2>
            <p className="auth-subtitle">{mode === 'signin' ? 'A little clarity is waiting for you.' : 'Let’s make money feel a little more human.'}</p>
            {!supabaseConfigured && <p className="auth-message notice-message" role="status">Auth screens are ready. Add your Firebase web app configuration to <code>apps/web/.env.local</code> to enable accounts.</p>}

            <button className="google-button" type="button" onClick={continueWithGoogle} disabled={busy}>
              <svg aria-hidden="true" width="17" height="17" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.61l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.77 17.74 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.25 5.48-4.73 7.18l7.66 5.94c4.47-4.13 7.11-10.2 7.11-17.59Z"/><path fill="#FBBC05" d="M10.53 28.59A14.47 14.47 0 0 1 9.75 24c0-1.59.27-3.12.76-4.59l-7.98-6.19A23.89 23.89 0 0 0 0 24c0 3.9.93 7.59 2.56 10.78l7.97-6.19Z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.81l-7.66-5.94c-2.13 1.43-4.85 2.27-8.24 2.27-6.26 0-11.57-4.27-13.46-10.09l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/></svg>
              Continue with Google
            </button>

            <div className="auth-divider"><span /> <i>or use email</i> <span /></div>
            <div className="auth-tabs" role="tablist" aria-label="Account access"><button role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'selected' : ''} onClick={() => { setMode('signin'); setError(''); setNotice(''); }}>Sign in</button><button role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'selected' : ''} onClick={() => { setMode('signup'); setError(''); setNotice(''); }}>Create account</button></div>

            <form className="auth-form" onSubmit={submit}>
              <label htmlFor="email">Email address</label>
              <div className="auth-input-wrap"><Mail size={16} /><input id="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
              <label htmlFor="password">Password</label>
              <div className="auth-input-wrap"><LockKeyhole size={16} /><input id="password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} placeholder="At least 8 characters" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /><button className="reveal-password" type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
              {error && <p className="auth-message error-message" role="alert">{error}</p>}
              {notice && <p className="auth-message notice-message" role="status">{notice}</p>}
              <button className="auth-submit" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <>{mode === 'signin' ? 'Sign in to your space' : 'Create your space'} <ArrowRight size={16} /></>}</button>
            </form>
            <p className="auth-legal">By continuing, you agree to use SpendCircle to support your own financial decisions. Your data stays yours.</p>
          </div>
          <div className="auth-footnote"><span>Already part of a circle?</span> Sign in with the email you were invited with.</div>
        </section>
      </div>
    </main>
  );
}
