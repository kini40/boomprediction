'use client';
import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { api, ApiError, fetcher } from '@/lib/api';
import type { Role, Subscription } from '@/lib/types';
import { Button, Empty, ErrorBox, Icon, Spinner } from '@/components/ui';

interface U { id: string; name: string; email: string; role: Role; createdAt: string; isPro: boolean; subscription: Subscription | null }
const SEL = 'rounded-sm bg-dark-surface-container-low border border-dark-outline px-2 py-1 font-body text-body-sm text-dark-on-surface focus:border-dark-primary focus:ring-0';

function UserRow({ u, onChanged }: { u: U; onChanged: () => void }) {
  const [interval, setIntervalV] = useState<'monthly' | 'yearly'>('monthly');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function act(grant: boolean) {
    if (!grant && !window.confirm(`Revoke Pro access for ${u.email}?`)) return;
    setBusy(true); setErr(null);
    try {
      const d = days.trim() === '' ? null : Number(days);
      if (grant && d !== null && (!Number.isInteger(d) || d < 1)) throw new Error('Days must be a whole number ≥ 1 (or empty for no end date).');
      if (grant) await api(`/admin/users/${u.id}/pro`, { body: { interval, days: d } });
      else await api(`/admin/users/${u.id}/pro`, { method: 'DELETE' });
      onChanged();
    } catch (e) { setErr(e instanceof ApiError || e instanceof Error ? e.message : 'Failed'); }
    finally { setBusy(false); }
  }
  const s = u.subscription;
  return (
    <tr className="align-top">
      <td className="py-3 pl-gutter-lg pr-gutter-md"><div className="font-headline text-label-lg text-dark-on-surface flex items-center gap-gutter-xs">{u.name}{u.role === 'admin' && <span className="rounded-sm bg-dark-primary-container text-dark-on-primary-container px-1.5 font-label text-label-sm">ADMIN</span>}</div><div className="font-label text-label-sm text-dark-on-surface-variant">{u.email}</div></td>
      <td className="py-3 px-gutter-md">
        <span className={`rounded-sm px-2 py-0.5 font-label text-label-sm ${u.isPro ? 'bg-dark-success-container text-dark-on-success-container' : 'bg-dark-surface-container-high text-dark-on-surface-variant'}`}>{u.isPro ? 'Pro' : 'Free'}</span>
        {s && <div className="mt-1 font-label text-label-sm text-dark-on-surface-variant">{s.source} · {s.currentPeriodEnd ? `until ${new Date(s.currentPeriodEnd).toLocaleDateString('en-GB')}` : 'no end date'}</div>}
      </td>
      <td className="py-3 px-gutter-md font-label text-label-sm text-dark-on-surface-variant">{new Date(u.createdAt).toLocaleDateString('en-GB')}</td>
      <td className="py-3 pl-gutter-md pr-gutter-lg">
        <div className="flex flex-wrap items-center justify-end gap-gutter-sm">
          <select aria-label={`Plan for ${u.email}`} value={interval} onChange={(e) => setIntervalV(e.target.value as 'monthly' | 'yearly')} className={SEL}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select>
          <input aria-label={`Days of access for ${u.email}`} placeholder="days (∞)" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} className={`${SEL} w-20`} />
          <Button size="sm" disabled={busy} onClick={() => void act(true)}>{u.isPro ? 'Extend' : 'Grant Pro'}</Button>
          {u.isPro && <Button size="sm" variant="danger" disabled={busy} onClick={() => void act(false)}>Revoke</Button>}
        </div>
        {err && <div role="alert" className="mt-1 text-right font-label text-label-sm text-dark-error">{err}</div>}
      </td>
    </tr>
  );
}

export function UsersAdmin({ onChanged }: { onChanged: () => void }) {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const { data, error, mutate } = useSWR<{ items: U[]; total: number; proMembers: number }>(`/admin/users?limit=100${dq ? `&q=${encodeURIComponent(dq)}` : ''}`, fetcher, { keepPreviousData: true });
  return (
    <section className="rounded-lg bg-dark-surface-container border border-dark-outline overflow-hidden flex flex-col">
      <div className="p-gutter-lg border-b border-dark-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-sm"><Icon name="group" className="text-title-md text-dark-primary" /><h2 className="font-headline text-title-md text-dark-on-surface">Users &amp; Pro Access</h2>{data && <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">{data.proMembers} Pro of {data.total}</span>}</div>
        <input type="search" aria-label="Search users" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} className={`${SEL} w-56`} />
      </div>
      {error ? <div className="p-gutter-lg"><ErrorBox message={(error as Error).message} onRetry={() => mutate()} /></div>
        : !data ? <Spinner />
        : data.items.length === 0 ? <div className="p-gutter-lg"><Empty icon="group">No users found.</Empty></div>
        : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse tabular-nums">
              <thead><tr className="border-b border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm">
                <th className="py-3 pl-gutter-lg pr-gutter-md font-medium">User</th><th className="py-3 px-gutter-md font-medium">Access</th><th className="py-3 px-gutter-md font-medium">Joined</th><th className="py-3 pl-gutter-md pr-gutter-lg font-medium text-right">Pro AI Chat</th>
              </tr></thead>
              <tbody className="divide-y divide-dark-outline-variant font-body text-body-sm text-dark-on-surface">{data.items.map((u) => <UserRow key={u.id} u={u} onChanged={() => { void mutate(); onChanged(); }} />)}</tbody>
            </table>
          </div>
        )}
    </section>
  );
}
