'use client';

import { useEffect } from 'react';

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(`[app] ${error.message}`);
  }, [error]);

  return (
    <main className="onboarding-page">
      <section className="onboarding-card" role="alert">
        <p className="eyebrow">SOMETHING NEEDS ANOTHER TRY</p>
        <h1>We hit a<br /><em>small snag.</em></h1>
        <p className="onboarding-intro">{error.message || 'An unexpected error occurred.'}</p>
        <button className="auth-submit" type="button" onClick={() => reset()}>Try Again</button>
      </section>
    </main>
  );
}
