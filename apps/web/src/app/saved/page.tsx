'use client';
import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import type { Dashboard, League, Match, TeamHit } from '@/lib/types';
import { MARKET_LABELS, MARKETS } from '@/server/lib/markets';
import { FIELD } from '@/components/AiReports';
import { AppShell, PageHeader } from '@/components/AppShell';
import { Chip, useFavourites } from '@/components/Follow';
import { MatchCard } from '@/components/MatchCard';
import { Empty, ErrorBox, fmtDate, fmtTime, LinkButton, Spinner } from '@/components/ui';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section aria-label={title} className="flex flex-col gap-gutter-sm"><h2 className="font-headline text-title-md text-dark-on-surface">{title}</h2>{children}</section>;
}
const Cards = ({ items }: { items: Match[] }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 lg:max-xl:grid-cols-1 gap-gutter-md items-stretch">{items.map((m) => <MatchCard key={m.id} match={m} />)}</div>
);

function Following() {
  const { data, has, toggle } = useFavourites();
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const teams = useSWR<{ items: TeamHit[] }>(dq.length >= 2 ? `/teams?q=${encodeURIComponent(dq)}` : null, fetcher);
  const leagues = useSWR<{ items: League[] }>('/leagues', fetcher);
  if (!data) return <Spinner label="Loading what you follow" />;
  const unfollowed = (leagues.data?.items ?? []).filter((l) => !has('league', l.slug));
  return (
    <div className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-lg">
      <div className="flex flex-col gap-gutter-sm">
        <h3 className="font-label text-label-md text-dark-on-surface">Teams</h3>
        <div className="flex flex-wrap gap-gutter-sm">
          {data.teams.map((t) => <Chip key={t.id} on onClick={() => void toggle('team', t.id)} label={t.name} icon="star" />)}
          {!data.teams.length && <p className="font-body text-body-sm text-dark-on-surface-variant">None yet.</p>}
        </div>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a team to follow" aria-label="Find a team to follow" className={FIELD} />
        {teams.data && dq.length >= 2 && (
          <div className="flex flex-wrap gap-gutter-sm">
            {teams.data.items.map((t) => <Chip key={t.id} on={has('team', t.id)} onClick={() => void toggle('team', t.id)} label={t.name} />)}
            {!teams.data.items.length && <p className="font-body text-body-sm text-dark-on-surface-variant">No team found.</p>}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-gutter-sm">
        <h3 className="font-label text-label-md text-dark-on-surface">Competitions</h3>
        <div className="flex flex-wrap gap-gutter-sm">{data.leagues.map((l) => <Chip key={l.slug} on onClick={() => void toggle('league', l.slug)} label={l.name} icon="star" />)}</div>
        <select value="" aria-label="Follow a competition" onChange={(e) => e.target.value && void toggle('league', e.target.value)} className={FIELD}>
          <option value="">Add a competition…</option>
          {unfollowed.map((l) => <option key={l.slug} value={l.slug}>{l.name}{l.country && l.country !== 'World' ? ` (${l.country})` : ''}</option>)}
        </select>
      </div>
      <div className="flex flex-col gap-gutter-sm">
        <h3 className="font-label text-label-md text-dark-on-surface">Markets</h3>
        <div className="flex flex-wrap gap-gutter-sm">{MARKETS.map((m) => <Chip key={m} on={has('market', m)} onClick={() => void toggle('market', m)} label={MARKET_LABELS[m]} />)}</div>
      </div>
    </div>
  );
}

export default function SavedPage() {
  const { data, error, mutate } = useSWR<Dashboard>('/me/dashboard', fetcher);
  return (
    <AppShell requireAuth>
      <PageHeader title="My Premier Predictz" back="/" />
      <main className="px-page-margin lg:px-gutter-xl lg:max-w-4xl flex flex-col gap-gutter-xl pb-gutter-xl">
        <nav aria-label="Saved items" className="flex flex-wrap gap-gutter-sm">
          <LinkButton href="/slip?tab=saved" variant="secondary" size="sm">My slips</LinkButton>
          <LinkButton href="/ai?tab=reports" variant="secondary" size="sm">My reports</LinkButton>
          <LinkButton href="/scanner" variant="secondary" size="sm">Saved searches</LinkButton>
          <LinkButton href="/notifications" variant="secondary" size="sm">Notifications</LinkButton>
        </nav>
        {error ? <ErrorBox message={error.message} onRetry={() => void mutate()} /> : !data ? <Spinner /> : (
          <>
            <Section title="Your teams and competitions">
              {data.followed.length ? <Cards items={data.followed} /> : <Empty icon="star">Follow a team or competition below and its fixtures appear here.</Empty>}
            </Section>
            {data.markets.length > 0 && (
              <Section title="Strongest in your markets">
                <ul className="rounded-lg bg-dark-surface-container border border-dark-outline divide-y divide-dark-outline-variant">
                  {data.markets.map((r) => (
                    <li key={`${r.matchId}:${r.market}`}>
                      <Link href={`/matches/${r.matchId}`} className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md hover:bg-dark-surface-container-high">
                        <span className="min-w-0">
                          <span className="block font-label text-label-md text-dark-on-surface">{r.home} v {r.away}</span>
                          <span className="block font-body text-body-sm text-dark-on-surface-variant">{MARKET_LABELS[r.market as keyof typeof MARKET_LABELS]} · {r.league} · {fmtDate(r.kickoffAt)} {fmtTime(r.kickoffAt)}</span>
                        </span>
                        <span className="font-label text-label-md text-dark-primary tabular-nums">{r.probability}%</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            <Section title="Saved matches">{data.saved.length ? <Cards items={data.saved} /> : <Empty icon="bookmark">Use “Save match” on a match page.</Empty>}</Section>
            {data.recent.length > 0 && <Section title="Recently viewed"><Cards items={data.recent} /></Section>}
            <Section title="Following"><Following /></Section>
          </>
        )}
      </main>
    </AppShell>
  );
}
