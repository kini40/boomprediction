'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import useSWR, { SWRConfig } from 'swr';
import { fetcher } from '@/lib/api';
import type { Insights, Match, MatchAnalysis } from '@/lib/types';
import { AiChat } from '@/components/AiChat';
import { AppShell, PageHeader } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { FollowBar } from '@/components/Follow';
import { AddToSlip } from '@/components/SlipParts';
import { AnalyticsTab, OutcomeBar, TeamNews, XgLine } from '@/components/MatchAnalytics';
import { FormTab, H2HTab, PreviewCard, RecentTab } from '@/components/MatchInsights';
import { Crest, Empty, ErrorBox, fmtDate, fmtTime, Icon, LeagueMark, LinkButton, OddsLine, OutcomeBadge, PlayerPhoto, Spinner } from '@/components/ui';

const TABS = [
  { id: 'overview', label: 'Overview' }, { id: 'analytics', label: 'Analytics' }, { id: 'lineups', label: 'Lineups' }, { id: 'stats', label: 'Stats' },
  { id: 'form', label: 'Form' }, { id: 'h2h', label: 'H2H' }, { id: 'recent', label: 'Recent' }, { id: 'ai', label: 'AI' },
] as const;
type Tab = (typeof TABS)[number]['id'];

function Scoreboard({ m }: { m: Match }) {
  const hasScore = m.status !== 'upcoming' && m.homeScore != null && m.awayScore != null;
  const outcome = m.tip?.outcome;
  const chip = m.status === 'ended'
    ? { text: `FT${outcome && outcome !== 'pending' ? ` · ${outcome === 'won' ? 'Won' : 'Lost'}` : ''}`, cls: outcome === 'lost' ? 'bg-dark-error-container text-dark-on-error-container' : 'bg-dark-success-container text-dark-on-success-container' }
    : m.status === 'live' ? { text: m.clock ?? 'Live', cls: 'bg-dark-primary-container text-dark-on-primary-container' }
    : { text: m.clock ?? `${fmtDate(m.kickoffAt)} · ${fmtTime(m.kickoffAt)}`, cls: 'bg-dark-surface-container-high text-dark-on-surface-variant' };
  return (
    <section aria-label="Match scoreboard" className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md">
      <span className="flex items-center justify-center gap-gutter-xs font-label text-label-md text-dark-on-surface-variant"><LeagueMark league={m.league} className="w-5 h-5" />{m.league.name}{m.league.country && m.league.country !== 'World' ? ` · ${m.league.country}` : ''}</span>
      <div className="grid grid-cols-3 items-center gap-gutter-sm">
        <div className="flex flex-col items-center gap-gutter-xs text-center"><Crest colors={m.home.colors} logo={m.home.logoUrl} size="lg" /><span className="font-label text-label-sm text-dark-on-surface">{m.home.name}</span></div>
        <div className="flex flex-col items-center gap-gutter-sm text-center">
          <span className="font-score text-score-lg text-dark-on-surface tabular-nums whitespace-nowrap">{hasScore ? `${m.homeScore} : ${m.awayScore}` : 'vs'}</span>
          <span className={`inline-flex items-center rounded-sm px-gutter-sm py-0.5 font-label text-label-sm tabular-nums ${chip.cls}`}>{chip.text}</span>
        </div>
        <div className="flex flex-col items-center gap-gutter-xs text-center"><Crest colors={m.away.colors} logo={m.away.logoUrl} size="lg" /><span className="font-label text-label-sm text-dark-on-surface">{m.away.name}</span></div>
      </div>
      {m.tip && (
        <div className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline px-gutter-md py-gutter-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-xs min-w-0">
              <Icon name="tips_and_updates" fill className="text-body-md text-dark-primary" />
              <span className="font-label text-label-sm text-dark-on-surface-variant">AI Tip:</span>
              <span className="font-label text-label-md text-dark-on-surface truncate">{m.tip.label}</span>
            </div>
            <OutcomeBadge outcome={m.tip.outcome} confidence={m.tip.confidence} />
          </div>
          <OddsLine odds={m.tip.odds} />
        </div>
      )}
    </section>
  );
}

const KIND: Record<string, { icon: string; word: string }> = {
  goal: { icon: 'sports_soccer', word: 'Goal' }, yellow: { icon: 'square', word: 'Yellow card' }, red: { icon: 'square', word: 'Red card' },
};

function Overview({ m, ins, loading, analysis, onAnalytics }: { m: Match; ins: Insights | undefined; loading: boolean; analysis: MatchAnalysis | undefined; onAnalytics: () => void }) {
  const events = m.events ?? [];
  return (
    <div className="flex flex-col gap-gutter-md">
      <OutcomeBar m={m} />
      <XgLine m={m} data={analysis} onMore={onAnalytics} />
      <PreviewCard ins={ins} loading={loading} />
      <div className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md">
        <h2 className="font-headline text-title-md text-dark-on-surface">Match Timeline</h2>
        {events.length === 0 ? <p className="font-body text-body-sm text-dark-on-surface-variant">{m.status === 'upcoming' ? 'The timeline appears once the match kicks off.' : 'No events recorded.'}</p> : (
          <ol className="flex flex-col">
            {events.map((e, i) => (
              <li key={i} className="flex items-center justify-between py-gutter-xs border-b border-dark-outline-variant last:border-0">
                <span className="font-body text-body-sm text-dark-on-surface">{e.player} ({KIND[e.kind]?.word ?? e.kind}) <span className="text-dark-on-surface-variant">· {e.side === 'home' ? m.home.name : m.away.name}</span></span>
                <span className="font-label text-label-sm text-dark-primary tabular-nums">{e.minute}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-title-md text-dark-on-surface">AI Confidence by Market</h2>
        {m.markets.some((p) => p.odds) && <p className="font-body text-body-sm text-dark-on-surface-variant">Next to each market: the best bookmaker price, the bookmakers' own probability (margin removed), and how far the AI is from them.</p>}
        {m.markets.length === 0 ? <p className="font-body text-body-sm text-dark-on-surface-variant">No predictions yet.</p> : m.markets.map((p) => (
          <div key={p.market} className="flex flex-col gap-gutter-xs">
            <div className="flex justify-between font-label text-label-sm tabular-nums">
              <span className={p.selected ? 'text-dark-primary' : 'text-dark-on-surface'}>{p.label}{p.selected ? ' · AI tip' : ''}</span>
              <span className="text-dark-on-surface-variant">
                {analysis?.results[p.market] != null && (
                  <span className={`mr-gutter-sm ${analysis.results[p.market] ? 'text-dark-success' : 'text-dark-error'}`}>{analysis.results[p.market] ? '✓ happened' : '✗ did not'}</span>
                )}
                {p.confidence}%
              </span>
            </div>
            <div className="flex items-center justify-between gap-gutter-sm">
              <OddsLine odds={p.odds} compact />
              {m.sport === 'football' && m.status === 'upcoming' && <span className="ml-auto"><AddToSlip pick={{ matchId: m.id, market: p.market }} label={p.label} /></span>}
            </div>
            <div className="h-1.5 rounded-full bg-dark-surface-container-high overflow-hidden"><div className={`h-full ${p.selected ? 'bg-dark-primary' : 'bg-dark-on-surface-variant'}`} style={{ width: `${p.confidence}%` }} /></div>
          </div>
        ))}
        <p className="font-body text-body-sm text-dark-on-surface-variant">Picks are analytical suggestions, never guarantees.</p>
      </div>
    </div>
  );
}

function Lineups({ m }: { m: Match }) {
  const home = m.lineups?.find((l) => l.side === 'home'), away = m.lineups?.find((l) => l.side === 'away');
  if (!home && !away) return <Empty icon="groups">Lineups are not available for this match yet.</Empty>;
  const Side = ({ team, l }: { team: string; l: NonNullable<typeof home> | undefined }) => (
    <div className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md">
      <div className="flex items-center justify-between"><span className="font-headline text-title-md text-dark-on-surface">{team}</span><span className="font-label text-label-sm text-dark-on-surface-variant">{l?.formation ?? '—'}</span></div>
      {l ? <ul className="grid grid-cols-2 gap-gutter-sm">{l.players.map((p) => (
        <li key={p.number + p.name} className="flex items-center gap-gutter-sm">
          <PlayerPhoto src={p.photo} name={p.name} size="sm" />
          <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums w-5 text-right">{p.number}</span>
          <span className="font-label text-label-sm text-dark-on-surface">{p.name}</span>
        </li>))}</ul> : <p className="font-body text-body-sm text-dark-on-surface-variant">Not announced.</p>}
    </div>
  );
  return <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md"><Side team={m.home.name} l={home} /><Side team={m.away.name} l={away} /></div>;
}

function Stats({ m }: { m: Match }) {
  if (!m.stats?.length) return <Empty icon="bar_chart">Stats are not available for this match yet.</Empty>;
  return (
    <div className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md">
      {m.stats.map((s) => {
        const total = s.home + s.away || 1, hp = s.isPercent ? s.home : Math.round((s.home / total) * 100);
        const fmt = (n: number) => `${n}${s.isPercent ? '%' : ''}`;
        return (
          <div key={s.label} className="flex flex-col gap-gutter-xs">
            <div className="flex justify-between font-label text-label-sm tabular-nums"><span className="text-dark-on-surface">{fmt(s.home)}</span><span className="text-dark-on-surface-variant">{s.label}</span><span className="text-dark-primary">{fmt(s.away)}</span></div>
            <div className="w-full h-2 rounded-full bg-dark-surface-container-high overflow-hidden flex"><div className="bg-dark-on-surface-variant h-full" style={{ width: `${hp}%` }} /><div className="bg-dark-primary h-full" style={{ width: `${100 - hp}%` }} /></div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * The match page. `fallback` is what the server already read, so the first page a visitor (or a search engine) gets has
 * the score, form, head-to-head, odds and preview in it; the live score then refreshes in the browser.
 */
export function MatchCenter({ id, fallback }: { id: string; fallback: Record<string, unknown> }) {
  return <SWRConfig value={{ fallback }}><MatchView id={id} seeded={`/matches/${id}/analysis?as=free` in fallback} /></SWRConfig>;
}

function MatchView({ id, seeded }: { id: string; seeded: boolean }) {
  // The chosen tab comes from the address after the page has loaded, so the page the server builds is the same for everyone.
  const [tab, setTabState] = useState<Tab>('overview');
  useEffect(() => {
    const t = TABS.find((x) => x.id === new URLSearchParams(window.location.search).get('tab'))?.id;
    if (t) setTabState(t);
  }, []);
  const setTab = (t: Tab) => { setTabState(t); window.history.replaceState(null, '', `${window.location.pathname}?tab=${t}`); };
  const { data, error, mutate } = useSWR<{ match: Match }>(`/matches/${id}`, fetcher, { refreshInterval: 30_000 });
  const m = data?.match;
  // Form, head-to-head and recent games are always in the page (hidden until their tab is chosen), so search engines read them.
  // They are downloaded the first time a football match is opened (a few seconds), then cached.
  const insights = useSWR<Insights>(m?.sport === 'football' ? `/matches/${id}/insights` : null, fetcher, { revalidateOnFocus: false, revalidateIfStale: false });
  // Members get their Pro part once the session is known; everyone else already has the free one from the server.
  const { user, ready } = useAuth();
  const analysis = useSWR<MatchAnalysis>(
    (ready || seeded) && m && ['overview', 'analytics', 'lineups'].includes(tab) ? `/matches/${id}/analysis?as=${ready && user?.isPro ? 'pro' : 'free'}` : null,
    fetcher, { revalidateOnFocus: false, revalidateIfStale: false });

  return (
    <AppShell>
      <PageHeader title="Premier Predictz" back="/" tag="p" />
      <main className="px-page-margin lg:px-gutter-xl flex flex-col gap-gutter-lg lg:max-w-4xl pb-gutter-xl">
        {error ? <ErrorBox message={(error as Error).message} onRetry={() => mutate()} /> : !m ? <Spinner /> : (
          <>
            <div className="flex flex-col gap-gutter-xs">
              <h1 className="font-headline text-title-lg text-dark-on-surface text-balance">{m.home.name} vs {m.away.name} Prediction &amp; Tips</h1>
              <p className="font-label text-label-md text-dark-on-surface-variant">{m.league.name} · {fmtDate(m.kickoffAt)}</p>
            </div>
            <Scoreboard m={m} />
            <FollowBar match={m} />
            <div className="flex overflow-x-auto gap-gutter-lg border-b border-dark-outline-variant pb-gutter-sm" role="tablist" aria-label="Match center sections">
              {TABS.map((t) => (
                <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                  className={`inline-flex shrink-0 items-center justify-center gap-1 font-label text-label-md py-1 transition-colors duration-state-change ${tab === t.id ? 'text-dark-primary border-b-2 border-dark-primary' : 'text-dark-on-surface-variant hover:text-dark-on-surface'}`}>
                  {t.label}{t.id === 'ai' && <span className="rounded-sm bg-dark-primary text-dark-on-primary px-1 font-label text-label-sm">PRO</span>}
                </button>
              ))}
            </div>
            <section role="tabpanel" aria-label={tab}>
              {tab === 'overview' && <Overview m={m} ins={insights.data} loading={insights.isLoading} analysis={analysis.data} onAnalytics={() => setTab('analytics')} />}
              {tab === 'analytics' && <AnalyticsTab m={m} data={analysis.data} error={!!analysis.error} />}
              {tab === 'lineups' && <div className="flex flex-col gap-gutter-md"><TeamNews m={m} data={analysis.data} /><Lineups m={m} /></div>}
              {tab === 'stats' && <Stats m={m} />}
              <div hidden={tab !== 'form'}><FormTab m={m} ins={insights.data} loading={insights.isLoading} /></div>
              <div hidden={tab !== 'h2h'}><H2HTab m={m} ins={insights.data} loading={insights.isLoading} /></div>
              <div hidden={tab !== 'recent'}><RecentTab m={m} ins={insights.data} loading={insights.isLoading} /></div>
              {tab === 'ai' && (
                <div className="flex flex-col gap-gutter-lg">
                  {m.sport === 'football' && <div><LinkButton href={`/ai?tab=analyst&match=${m.id}`} variant="secondary" size="sm"><Icon name="description" className="text-body-md" />Write a full match report</LinkButton></div>}
                  <AiChat matchId={m.id} inline prompts={[`Why ${m.tip?.label ?? 'this tip'}?`, 'Key factors for this match', 'How confident is the model?']} />
                </div>
              )}
            </section>
            <Link href="/" className="font-label text-label-sm text-dark-primary hover:underline self-start">← All matches</Link>
          </>
        )}
      </main>
    </AppShell>
  );
}
