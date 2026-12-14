'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, LoaderCircle, UsersRound } from 'lucide-react';

export default function JoinCirclePage() {
  const router = useRouter();
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setToken(new URLSearchParams(window.location.search).get('token') ?? ''); }, []);

  async function accept() {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/v1/circle-invitations/accept', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
      const result = await response.json();
      if (!response.ok) { setError(result?.error?.message ?? 'This invitation could not be accepted.'); setBusy(false); return; }
      router.replace('/circles'); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'This invitation could not be accepted.'); setBusy(false); }
  }

  return <main className="onboarding-page"><section className="onboarding-card invitation-card"><div className="onboarding-icon"><UsersRound size={19} /></div><p className="eyebrow">A CIRCLE IS WAITING</p><h1>Make it a<br /><em>shared plan.</em></h1><p className="onboarding-intro">This invitation is tied to your email address. Sign in with the email it was sent to, then accept to join.</p>{error && <p className="auth-message error-message" role="alert">{error}</p>}<button className="auth-submit" type="button" disabled={!token || busy} onClick={accept}>{busy ? <LoaderCircle size={16} className="spin" /> : <>Accept invitation <ArrowRight size={15} /></>}</button></section></main>;
}
