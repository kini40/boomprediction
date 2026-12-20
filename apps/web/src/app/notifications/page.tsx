'use client';
import Link from 'next/link';
import { useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { api, ApiError, fetcher } from '@/lib/api';
import { usePreferences } from '@/lib/prefs';
import type { AppNotification, Preferences } from '@/lib/types';
import { AppShell, PageHeader } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { Button, Empty, ErrorBox, Icon, Spinner, Switch } from '@/components/ui';

const ICON: Record<string, string> = { prediction: 'tips_and_updates', soon: 'event', lineups: 'groups', kickoff: 'sports', result: 'flag', slip: 'receipt_long', scanner: 'filter_alt' };
const KINDS: { key: keyof Preferences['notify']; label: string }[] = [
  { key: 'newPrediction', label: 'New tips for teams and competitions you follow' }, { key: 'favouriteFixture', label: 'A followed fixture is within a day' },
  { key: 'lineups', label: 'Line-ups are out' }, { key: 'kickoff', label: 'Kickoff' }, { key: 'result', label: 'Full time and whether the tip came in' },
  { key: 'slipSettled', label: 'Your slips are settled' }, { key: 'scanner', label: 'New fixtures for your saved searches (Pro)' },
];
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

function Settings() {
  const { user, setUser } = useAuth();
  const prefs = usePreferences();
  const [error, setError] = useState<string | null>(null);
  if (!user || !prefs.data) return null;
  const run = async (fn: () => Promise<void>) => { setError(null); try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not save.'); } };
  return (
    <section aria-label="Notification settings" className="rounded-lg bg-dark-surface-container border border-dark-outline divide-y divide-dark-outline-variant">
      <Switch label="All notifications" on={user.notificationsEnabled}
        onChange={(v) => void run(async () => setUser((await api<{ user: typeof user }>('/me', { method: 'PATCH', body: { notificationsEnabled: v } })).user))} />
      {user.notificationsEnabled && KINDS.map((k) => (
        <Switch key={k.key} label={k.label} on={prefs.data!.notify[k.key]}
          onChange={(v) => void run(async () => { await prefs.mutate(await api<Preferences>('/me/preferences', { method: 'PATCH', body: { notify: { [k.key]: v } } }), false); })} />
      ))}
      {error && <div className="p-gutter-lg"><ErrorBox message={error} /></div>}
      <p className="p-gutter-lg font-body text-body-sm text-dark-on-surface-variant">Notifications appear here in the app. Email and phone alerts are not available.</p>
    </section>
  );
}

export default function NotificationsPage() {
  const { mutate: mutateAll } = useSWRConfig();
  const { data, error, mutate } = useSWR<{ items: AppNotification[] }>('/notifications', fetcher, { refreshInterval: 60_000 });
  const read = async (ids?: number[]) => {
    await api('/notifications/read', { body: ids ? { ids } : {} });
    await Promise.all([mutate(), mutateAll('/notifications/unread')]);
  };
  return (
    <AppShell requireAuth>
      <PageHeader title="Notifications" back="/" right={data?.items.some((n) => !n.readAt) ? <Button variant="ghost" size="sm" onClick={() => void read()}>Mark all read</Button> : undefined} />
      <main className="px-page-margin lg:px-gutter-xl lg:max-w-2xl flex flex-col gap-gutter-xl pb-gutter-xl">
        {error ? <ErrorBox message={error.message} onRetry={() => void mutate()} /> : !data ? <Spinner />
          : !data.items.length ? <Empty icon="notifications">Nothing yet. Follow a team or save a match and you will hear about it here.</Empty> : (
            <ul className="rounded-lg bg-dark-surface-container border border-dark-outline divide-y divide-dark-outline-variant overflow-hidden">
              {data.items.map((n) => (
                <li key={n.id}>
                  <Link href={n.href} onClick={() => { if (!n.readAt) void read([n.id]); }} className="flex items-start gap-gutter-md px-gutter-lg py-gutter-md hover:bg-dark-surface-container-high">
                    <Icon name={ICON[n.kind] ?? 'notifications'} className={`text-title-md ${n.readAt ? 'text-dark-on-surface-variant' : 'text-dark-primary'}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block font-label text-label-md ${n.readAt ? 'text-dark-on-surface-variant' : 'text-dark-on-surface'}`}>{n.title}{!n.readAt && <span className="sr-only"> (unread)</span>}</span>
                      <span className="block font-body text-body-sm text-dark-on-surface-variant">{n.body} · {when(n.createdAt)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        <Settings />
      </main>
    </AppShell>
  );
}
