'use client';
import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import type { League, LeagueGroup, Match, ScorerRow } from '@/lib/types';
import { useDebounced, useIsDesktop } from '@/lib/hooks';
import { AiCompanion } from '@/components/AiCompanion';
import { AppShell, GreetingHeader } from '@/components/AppShell';
import { BlogFeed } from '@/components/BlogFeed';
import { TrebleCards } from '@/components/TrebleCards';
import { LeagueDropdown } from '@/components/LeagueDropdown';
import { LeaguesPanel } from '@/components/LeaguesPanel';
import { MatchCard } from '@/components/MatchCard';
import { FaqSection, SeoArticle } from '@/components/SeoSections';
import { SiteFooter } from '@/components/SiteFooter';
import { Empty, ErrorBox, Icon, LeagueLogo, PlayerPhoto, Spinner } from '@/components/ui';

const FILTERS = [
  { id: 'all', label: 'All' }, { id: 'live', label: 'Live' }, { id: 'upcoming', label: 'Upcoming' }, { id: 'ended', label: 'Ended' },
] as const;
type Filter = (typeof FILTERS)[number]['id'];
const DAYS = [{ off: -1, label: 'Yesterday' }, { off: 0, label: 'Today' }, { off: 1, label: 'Tomorrow' }] as const;

/** [start, end) of a local calendar day, as ISO instants. */
function dayRange(offset: number) {
  const s = new Date(); s.setHours(0, 0, 0, 0); s.setDate(s.getDate() + offset);
  const e = new Date(s); e.setDate(e.getDate() + 1);
  return { from: s.toISOString(), to: e.toISOString() };
}

function SearchBar({ value, onChange, className = '' }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <form role="search" onSubmit={(e) => e.preventDefault()}
      className={`w-full flex items-center gap-gutter-sm rounded-DEFAULT bg-dark-surface-container border border-dark-outline px-gutter-lg py-2.5 focus-within:border-dark-primary transition-colors duration-state-change ${className}`}>
      <Icon name="search" className="text-title-md text-dark-on-surface-variant" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Search by events, teams" placeholder="Search by events, teams"
        className="w-full bg-transparent border-none p-0 font-body text-body-md text-dark-on-surface placeholder:text-dark-on-surface-variant focus:ring-0" />
    </form>
  );
}

/** Stylised football pitch used as the banner backdrop (mown stripes, touchlines, centre circle, penalty areas). */
function PitchBackdrop({ tint }: { tint: string }) {
  return (
    <svg aria-hidden="true" className="absolute inset-0 w-full h-full" viewBox="0 0 800 300" preserveAspectRatio="xMidYMid slice">
      <rect width="800" height="300" fill={tint} />
      {Array.from({ length: 10 }, (_, n) => (
        <rect key={n} x={n * 80} y="0" width="80" height="300" fill={n % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.10)'} />
      ))}
      <g fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="2.5">
        <rect x="24" y="20" width="752" height="260" />
        <line x1="400" y1="20" x2="400" y2="280" />
        <circle cx="400" cy="150" r="52" />
        <rect x="24" y="85" width="96" height="130" />
        <rect x="680" y="85" width="96" height="130" />
        <rect x="24" y="120" width="36" height="60" />
        <rect x="740" y="120" width="36" height="60" />
        <path d="M120 125 A40 40 0 0 1 120 175" />
        <path d="M680 125 A40 40 0 0 0 680 175" />
      </g>
      <circle cx="400" cy="150" r="4" fill="rgba(255,255,255,0.4)" />
    </svg>
  );
}

const PITCH_TINTS = ['#14391f', '#1b3a52', '#33210f', '#2b1a43', '#0f3a37', '#3a1620'];

function TournamentBanner({ leagues, onExplore }: { leagues: League[]; onExplore: (slug: string) => void }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (leagues.length < 2 || paused) return;
    const t = setInterval(() => setI((x) => (x + 1) % leagues.length), 6000);
    return () => clearInterval(t);
  }, [leagues.length, paused]);
  const idx = leagues.length ? i % leagues.length : 0;
  const l = leagues[idx];
  const scorers = useSWR<{ items: ScorerRow[] }>(l ? `/leagues/${l.slug}/scorers` : null, fetcher);
  const stars = (scorers.data?.items ?? []).slice(0, 3);
  const go = (n: number) => setI((idx + n + leagues.length) % leagues.length);
  return (
    <section aria-labelledby="tournaments-heading" aria-roledescription="carousel" className="flex flex-col gap-gutter-md"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <h2 id="tournaments-heading" className="font-headline text-title-md text-dark-on-surface lg:sr-only">Tournaments</h2>
      <div className="relative rounded-lg overflow-hidden border border-dark-outline min-h-44 lg:min-h-52 flex items-center bg-field">
        {/* key restarts the fade whenever the slide changes */}
        <div key={l?.slug ?? 'none'} className="absolute inset-0 animate-[bannerIn_600ms_ease-out]">
          <PitchBackdrop tint={PITCH_TINTS[idx % PITCH_TINTS.length]} />
          <div className="absolute inset-0 bg-gradient-to-r from-field/90 via-field/45 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-field/60 via-transparent to-transparent" />
        </div>

        <div className="relative z-10 w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md px-12 py-gutter-lg">
          <div className="flex flex-col items-start gap-gutter-md min-w-0 flex-1">
            <div>
              {l?.country && l.country !== 'World' && <p className="font-label text-label-sm text-dark-on-surface-variant uppercase tracking-wide">{l.country}</p>}
              <h3 className="font-display text-headline-lg-mobile lg:text-headline-lg text-dark-on-surface uppercase text-balance">{l?.name ?? 'Premier League'}</h3>
            </div>
            <button type="button" onClick={() => l && onExplore(l.slug)}
              className="inline-flex items-center justify-center rounded-full bg-dark-primary text-dark-on-primary border border-dark-primary px-gutter-xl py-1.5 lg:py-2 font-label text-label-md transition-opacity duration-state-change hover:opacity-90">
              Explore
            </button>
          </div>

          <div className="flex items-center gap-gutter-md lg:gap-gutter-lg sm:shrink-0">
            {stars.length > 0 && (
              <ul className="flex items-start gap-gutter-xs lg:gap-gutter-sm" aria-label={`${l?.name} top scorers`}>
                {stars.map((r) => (
                  <li key={r.player} className="flex flex-col items-center gap-1 w-14 lg:w-16 text-center">
                    <PlayerPhoto src={r.photoUrl} name={r.player} size="lg" />
                    <span className="hidden sm:block w-full truncate font-label text-label-sm text-dark-on-surface">{r.player.split(' ').slice(-1)[0]}</span>
                    <span className="hidden sm:block font-label text-label-sm text-dark-primary tabular-nums">{r.goals} goals</span>
                  </li>
                ))}
              </ul>
            )}
            <LeagueLogo src={l?.logoUrl} className="w-14 h-14 lg:w-20 lg:h-20" />
          </div>
        </div>

        {leagues.length > 1 && (
          <>
            <button type="button" aria-label="Previous tournament" onClick={() => go(-1)}
              className="absolute left-1.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/40 text-white border border-white/20 flex items-center justify-center hover:bg-black/60 transition-colors">
              <Icon name="chevron_left" className="text-title-md" />
            </button>
            <button type="button" aria-label="Next tournament" onClick={() => go(1)}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/40 text-white border border-white/20 flex items-center justify-center hover:bg-black/60 transition-colors">
              <Icon name="chevron_right" className="text-title-md" />
            </button>
          </>
        )}
      </div>
      <div className="flex items-center justify-center gap-gutter-xs" aria-label="Tournament slides">
        {leagues.map((x, n) => (
          <button key={x.slug} aria-label={`Show ${x.name}`} aria-current={n === idx} onClick={() => setI(n)} className={`h-1.5 rounded-full transition-all ${n === idx ? 'w-4 bg-dark-primary' : 'w-1.5 bg-dark-outline'}`} />
        ))}
      </div>
    </section>
  );
}

export function HomeFeed() {
  const desktop = useIsDesktop();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const [leagueSlug, setLeagueSlug] = useState<string | null>(null);
  const [day, setDay] = useState(0);
  const [visible, setVisible] = useState(8);
  useEffect(() => setVisible(8), [filter, dq, day]);

  const { data: leagues } = useSWR<{ items: League[] }>('/leagues', fetcher);

  // A day of predictions, shown as a few top picks plus one dropdown per competition.
  const dayParams = useMemo(() => {
    const p = new URLSearchParams({ sport: 'football' });
    Object.entries(dayRange(day)).forEach(([k, v]) => p.set(k, v));
    if (filter !== 'all') p.set('status', filter);
    if (dq) p.set('q', dq);
    return p;
  }, [filter, dq, day]);
  const groups = useSWR<{ items: LeagueGroup[] }>(`/matches/groups?${dayParams}`, fetcher, { refreshInterval: 60_000, keepPreviousData: true });
  // Kick-off times are shown in the visitor's own time zone; say which one (set after load, so the server page matches).
  const [zone, setZone] = useState('');
  useEffect(() => {
    setZone(new Intl.DateTimeFormat('en-GB', { timeZoneName: 'short' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value ?? '');
  }, []);
  const topParams = useMemo(() => {
    const p = new URLSearchParams(dayParams);
    p.set('order', 'picks'); p.set('limit', '3'); p.set('minConfidence', '65');
    if (filter === 'all') p.set('status', day < 0 ? 'ended' : 'upcoming,live');
    return p;
  }, [dayParams, filter, day]);
  const top = useSWR<{ items: Match[] }>(`/matches?${topParams}`, fetcher, { refreshInterval: 60_000, keepPreviousData: true });

  const explore = (slug: string) => {
    setLeagueSlug(slug);
    document.getElementById('football-leagues')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const tabs = (
    <div className="flex items-center gap-gutter-lg border-b border-dark-outline-variant pb-gutter-sm" role="tablist" aria-label="Match filter">
      {FILTERS.map((f) => (
        <button key={f.id} role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
          className={`font-label text-label-lg transition-colors duration-state-change ${filter === f.id ? 'text-dark-primary' : 'text-dark-on-surface-variant hover:text-dark-on-surface'}`}>
          {f.label}
        </button>
      ))}
    </div>
  );

  const footballFeed = (
    <section aria-label="Matches" className="flex flex-col gap-gutter-md">
      {tabs}
      <div className="flex items-center gap-gutter-xs" role="group" aria-label="Match day">
        {DAYS.map((d) => (
          <button key={d.off} aria-pressed={day === d.off} onClick={() => setDay(d.off)}
            className={`rounded-full px-gutter-md py-1.5 font-label text-label-sm transition-colors duration-state-change ${day === d.off ? 'bg-dark-primary text-dark-on-primary' : 'bg-dark-surface-container text-dark-on-surface-variant border border-dark-outline hover:text-dark-on-surface'}`}>
            {d.label}
          </button>
        ))}
      </div>

      {top.data && top.data.items.length > 0 && (
        <div className="flex flex-col gap-gutter-sm">
          <h2 className="flex items-center gap-gutter-xs font-headline text-title-md text-dark-on-surface">
            <Icon name="military_tech" fill className="text-title-md text-dark-primary" />Top picks
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:max-xl:grid-cols-1 gap-gutter-md items-stretch">
            {top.data.items.map((m) => <MatchCard key={m.id} match={m} />)}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-gutter-sm">
        <div className="flex items-baseline justify-between gap-gutter-sm">
          <h2 className="font-headline text-title-md text-dark-on-surface">Leagues</h2>
          {groups.data && (
            <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">
              {groups.data.items.reduce((n, g) => n + g.matches, 0)} predictions on this day · {groups.data.items.length} {groups.data.items.length === 1 ? 'league' : 'leagues'}{zone && ` · times in ${zone}`}
            </span>
          )}
        </div>
        {groups.error ? <ErrorBox message={groups.error.message} onRetry={() => groups.mutate()} />
          : !groups.data ? <Spinner label="Loading leagues" />
          : groups.data.items.length === 0 ? (
            <Empty icon="sports">{dq ? `No predictions found for "${dq}".` : `No ${filter === 'all' ? '' : filter + ' '}predictions for ${DAYS.find((d) => d.off === day)!.label.toLowerCase()} yet.`}</Empty>
          ) : (
            <>
              {groups.data.items.slice(0, visible).map((g) => <LeagueDropdown key={`${g.id}:${dayParams}`} group={g} query={dayParams} />)}
              {groups.data.items.length > visible && (
                <button type="button" onClick={() => setVisible((v) => v + 15)}
                  className="self-center rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline px-gutter-xl py-2 font-label text-label-md hover:border-dark-primary transition-colors duration-state-change">
                  Show more leagues ({groups.data.items.length - visible} more)
                </button>
              )}
            </>
          )}
      </div>
    </section>
  );

  return (
    <AppShell>
      <GreetingHeader />
      <main className="px-page-margin lg:px-gutter-xl pb-10 lg:pt-gutter-xl lg:pb-16 grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        <div className="lg:col-span-8 min-w-0 flex flex-col gap-gutter-xl">
          <SearchBar value={q} onChange={setQ} />
          <TournamentBanner leagues={leagues?.items ?? []} onExplore={explore} />

          {footballFeed}
          <LeaguesPanel title={desktop ? 'Top Football Leagues' : 'Top Leagues'} slug={leagueSlug} onSlug={setLeagueSlug} />
          {desktop === false && <BlogFeed variant="section" />}
          {desktop === false && <TrebleCards variant="section" />}
          <SeoArticle />
          <FaqSection />
        </div>

        {desktop && (
          <div className="lg:col-span-4 flex flex-col gap-gutter-xl">
            <AiCompanion />
            <BlogFeed variant="panel" />
            <TrebleCards variant="panel" />
          </div>
        )}
      </main>
      <SiteFooter />
    </AppShell>
  );
}
