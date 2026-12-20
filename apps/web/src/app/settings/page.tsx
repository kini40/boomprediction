'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { usePreferences } from '@/lib/prefs';
import type { Preferences, User } from '@/lib/types';
import { useAuth } from '@/components/AuthProvider';
import { AppShell } from '@/components/AppShell';
import { Button, ErrorBox, Icon, PasswordInput, Switch } from '@/components/ui';

const ROW = 'w-full p-gutter-lg flex items-center justify-between gap-gutter-md text-left hover:bg-dark-surface-container-high transition-colors duration-state-change';
const FIELD = 'w-full rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline px-gutter-lg py-3 font-body text-body-md text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:ring-0';

function Section({ id, open, onToggle, icon, title, subtitle, children }: { id: string; open: boolean; onToggle: () => void; icon: string; title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="rounded-lg bg-dark-surface-container border border-dark-outline overflow-hidden">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className={ROW}>
        <div className="flex items-center gap-gutter-md min-w-0">
          <span className="w-10 h-10 rounded-full bg-dark-surface-container-high border border-dark-outline flex items-center justify-center text-dark-on-surface shrink-0"><Icon name={icon} className="text-title-md" /></span>
          <div className="flex flex-col min-w-0"><span className="font-label text-label-lg text-dark-on-surface">{title}</span>{subtitle && <span className="font-body text-body-sm text-dark-on-surface-variant truncate">{subtitle}</span>}</div>
        </div>
        <Icon name={open ? 'expand_more' : 'chevron_right'} className="text-title-md text-dark-on-surface-variant" />
      </button>
      {open && <div id={id} className="border-t border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">{children}</div>}
    </div>
  );
}

export default function SettingsPage() {
  const { user, setUser, logout } = useAuth();
  const router = useRouter();
  const prefs = usePreferences();
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState(user?.name ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState('');
  const toggle = (id: string) => { setOpen(open === id ? null : id); setErr(null); setMsg(null); };

  async function patch(body: Partial<Pick<User, 'name'>>) {
    setBusy(true); setErr(null); setMsg(null);
    try { const r = await api<{ user: User }>('/me', { method: 'PATCH', body }); setUser(r.user); return true; }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save.'); return false; }
    finally { setBusy(false); }
  }
  async function saveName(e: FormEvent) { e.preventDefault(); if (await patch({ name: name.trim() })) setMsg('Saved.'); }
  async function deleteAccount(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api('/me', { method: 'DELETE', body: { password } }); await logout(); router.replace('/'); }
    catch (e2) { setErr(e2 instanceof ApiError ? e2.message : 'Could not delete the account.'); }
    finally { setBusy(false); }
  }
  if (!user) return <AppShell requireAuth><div /></AppShell>;
  
  return (
    <AppShell requireAuth>
      <header className="px-page-margin lg:px-gutter-xl pt-gutter-xl pb-gutter-md flex items-center justify-center lg:justify-start">
        <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-dark-on-surface tracking-tight">Premier Predictz</h1>
      </header>
      <main className="px-page-margin lg:px-gutter-xl lg:max-w-2xl flex flex-col gap-gutter-lg pb-gutter-xl">
        <h2 className="font-headline text-title-md text-dark-on-surface-variant">General Settings</h2>
        {err && <ErrorBox message={err} />}

        <Section id="personal-info" open={open === 'info'} onToggle={() => toggle('info')} icon="person" title="Personal information" subtitle={`${user.name} · ${user.isPro ? 'Pro Member' : 'Free plan'}`}>
          <form onSubmit={saveName} className="flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs"><label htmlFor="s-name" className="font-label text-label-sm text-dark-on-surface-variant">User Name</label><input id="s-name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} required className={FIELD} /></div>
            <div className="flex flex-col gap-gutter-xs"><label htmlFor="s-email" className="font-label text-label-sm text-dark-on-surface-variant">User Email</label><input id="s-email" value={user.email} readOnly className={`${FIELD} opacity-70`} /></div>
            <Button type="submit" disabled={busy || name.trim() === user.name}>{busy ? 'Saving…' : 'Save changes'}</Button>
            {msg && <p role="status" className="font-label text-label-sm text-dark-success">{msg}</p>}
          </form>
        </Section>

        <div className="rounded-lg bg-dark-surface-container border border-dark-outline divide-y divide-dark-outline-variant overflow-hidden">
          <Switch label="Hide bookmaker odds" on={!!prefs.data?.hideOdds} disabled={!prefs.data}
            onChange={(v) => void api<Preferences>('/me/preferences', { method: 'PATCH', body: { hideOdds: v } }).then((p) => prefs.mutate(p, false)).catch(() => setErr('Could not save.'))} />
          <Link href="/notifications" className={ROW}><span className="font-body text-body-md text-dark-on-surface">Notifications</span><Icon name="chevron_right" className="text-title-md text-dark-on-surface-variant" /></Link>
          <Link href="/saved" className={ROW}><span className="font-body text-body-md text-dark-on-surface">Favourite teams, competitions and markets</span><Icon name="chevron_right" className="text-title-md text-dark-on-surface-variant" /></Link>
          <Link href="/plans" className={ROW}><span className="font-body text-body-md text-dark-on-surface">Manage subscription</span><Icon name="chevron_right" className="text-title-md text-dark-on-surface-variant" /></Link>
          {[
            ['help', 'Help & Support', 'Questions about picks, plans or your account? Ask the AI Assistant (Pro) or contact the team that operates this Premier Predictz deployment.'],
            ['privacy', 'Privacy Policy', 'Premier Predictz stores the name and email you register with, your subscription status, the questions you ask the AI, and what you save or follow: matches, slips, reports, searches and recently viewed matches. Delete all data below removes your account and all of it.'],
            ['terms', 'Terms & Conditions', 'Premier Predictz provides analytical sports predictions for information only. Picks are suggestions, never guarantees, and nothing here is financial advice.'],
          ].map(([id, label, text]) => (
            <div key={id}>
              <button type="button" aria-expanded={open === id} onClick={() => toggle(id)} className={ROW}>
                <span className="font-body text-body-md text-dark-on-surface">{label}</span><Icon name={open === id ? 'expand_more' : 'chevron_right'} className="text-title-md text-dark-on-surface-variant" />
              </button>
              {open === id && <p className="px-gutter-lg pb-gutter-lg font-body text-body-sm text-dark-on-surface-variant text-pretty">{text}</p>}
            </div>
          ))}
          <div>
            <button type="button" aria-expanded={open === 'delete'} onClick={() => toggle('delete')} className={ROW}>
              <span className="font-body text-body-md text-dark-on-surface">Delete all Data</span><Icon name="delete" className="text-title-md text-dark-on-surface-variant" />
            </button>
            {open === 'delete' && (
              <form onSubmit={deleteAccount} className="px-gutter-lg pb-gutter-lg flex flex-col gap-gutter-md">
                <p className="font-body text-body-sm text-dark-on-surface-variant">This permanently deletes your account, subscription, AI history, slips, reports and saved items. It cannot be undone. Enter your password to confirm.</p>
                <PasswordInput autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" aria-label="Confirm password" className={FIELD} />
                <Button type="submit" variant="danger" disabled={busy || !password}>{busy ? 'Deleting…' : 'Permanently delete my account'}</Button>
              </form>
            )}
          </div>
          <button type="button" onClick={async () => { await logout(); router.replace('/'); }} className={ROW}>
            <span className="font-body text-body-md text-dark-error">Logout</span><Icon name="logout" className="text-title-md text-dark-error" />
          </button>
        </div>
      </main>
    </AppShell>
  );
}
