import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BookText, CalendarDays, ChartNoAxesCombined, Home as HomeIcon, Settings, UsersRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { createSupabaseServerClient } from '../lib/supabase/server';
import { LogoutButton } from '../app/logout-button';

const links = [
  { href: '/', label: 'Today', icon: HomeIcon },
  { href: '/ledger', label: 'Ledger', icon: BookText },
  { href: '/circles', label: 'Circles', icon: UsersRound },
  { href: '/insights', label: 'Insights', icon: ChartNoAxesCombined },
  { href: '/budgets', label: 'Budgets', icon: CalendarDays },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export async function PageFrame({ active, section, title, description, children }: {
  active: string;
  section: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const supabase = await createSupabaseServerClient();
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle();
  if (profileError) console.error(`[page-frame] profile query failed: ${profileError.message}`);
  const name = profile?.display_name ?? user.user_metadata.full_name ?? user.user_metadata.name ?? user.email ?? '';
  const initial = name.trim().slice(0, 1).toUpperCase();
  const today = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date());

  return <main className="app-shell"><aside className="sidebar"><Link prefetch className="brand" href="/" aria-label="SpendCircle home"><span className="brand-mark"><span /></span><span className="brand-word">spend<span>circle</span></span></Link><div className="workspace-label">YOUR SPACE</div><nav className="side-nav" aria-label="Main navigation">{links.map(({ href, label, icon: Icon }) => <Link prefetch className={`nav-link ${active === href ? 'active' : ''}`} href={href} key={href}><Icon size={19} strokeWidth={1.7} /><span>{label}</span>{active === href && <span className="nav-dot" />}</Link>)}</nav><div className="sidebar-bottom"><div className="sidebar-note"><span className="note-spark">✳</span><p>Small choices add up.<br /><b>Your plan adjusts with you.</b></p><span className="note-orbit" /></div><div className="profile-row"><Link prefetch className="profile-link" href="/settings"><div className="profile-avatar">{initial}</div><div className="profile-text"><b>{name}</b><span>{user.email}</span></div></Link><LogoutButton /></div></div></aside><section className="main-column"><header className="topbar"><div className="breadcrumb"><span>My money</span><span className="crumb-slash">/</span><b>{section}</b></div><div className="top-actions"><span className="date-button"><CalendarDays size={16} />{today}</span><div className="mobile-profile">{initial}</div></div></header><div className="page-content"><div className="welcome-row"><div><p className="eyebrow">{section.toUpperCase()}</p><h1>{title}</h1></div><p className="welcome-copy">{description}</p></div>{children}<footer className="page-footer"><span>Made for money that feels more human.</span><span><i /> All amounts in ₹ · Times in IST</span></footer></div></section></main>;
}
