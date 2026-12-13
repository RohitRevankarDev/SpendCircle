'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { signOut as firebaseSignOut } from 'firebase/auth';
import { getFirebaseAuth } from '../lib/firebase';

export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    await firebaseSignOut(getFirebaseAuth());
    router.replace('/login');
    router.refresh();
  }

  return <button className="signout-button" type="button" onClick={signOut} disabled={busy}><LogOut size={14} />{busy ? 'Signing out…' : 'Sign out'}</button>;
}
