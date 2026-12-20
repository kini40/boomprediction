'use client';
import Link from 'next/link';
import type { Match } from '@/lib/types';
import { matchPath } from '@/lib/matchPath';
import { useAuth } from './AuthProvider';
import { Crest, fmtDate, fmtTime, Icon, LeagueMark, OddsLine, OutcomeBadge, ProTag } from './ui';

function goalsFor(m: Match, side: 'home' | 'away') {
  return (m.events ?? []).filter((e) => e.side === side && e.kind === 'goal');
}

/** `showLeague` is turned off where the card already sits under its competition's heading. */
export function MatchCard({ match: m, showLeague = true }: { match: Match; showLeague?: boolean }) {
  const { user } = useAuth();
  const pro = !!user?.isPro;
  const hasScore = m.homeScore != null && m.awayScore != null && m.status !== 'upcoming';
  const hg = goalsFor(m, 'home'), ag = goalsFor(m, 'away');
  const showEvents = m.sport === 'football' && (hg.length > 0 || ag.length > 0);

  const status =
    m.status === 'live' ? { text: m.clock ?? 'Live', cls: 'text-dark-primary' }
    : m.status === 'ended' ? { text: m.clock ?? 'FT', cls: 'text-dark-success' }
    : { text: m.clock ?? 'Upcoming', cls: 'text-dark-on-surface-variant' }; // an upcoming game's clock only says it is postponed

  return (
    <article className="sport-stripe w-full h-full rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md hover:border-dark-outline transition-colors">
      <Link href={matchPath(m)} className="flex flex-col gap-gutter-md rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary" aria-label={`${m.home.name} vs ${m.away.name}, open match center`}>
        {showLeague && <header className="flex items-center justify-center gap-gutter-xs">
          <LeagueMark league={m.league} />
          <span className="font-label text-label-md text-dark-on-surface-variant">{m.league.name}</span>
        </header>}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-gutter-sm">
          <div className="flex flex-col items-center gap-gutter-xs text-center">
            <Crest colors={m.home.colors} logo={m.home.logoUrl} />
            <span className="font-label text-label-sm text-dark-on-surface">{m.home.name}</span>
          </div>
          <div className="flex flex-col items-center gap-gutter-xs text-center">
            <span className="font-score text-score-lg text-dark-on-surface tabular-nums whitespace-nowrap">
              {hasScore ? `${m.homeScore} : ${m.awayScore}` : fmtTime(m.kickoffAt)}
            </span>
            <span className={`font-label text-label-sm tabular-nums ${status.cls}`}>{status.text}</span>
            <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">{fmtDate(m.kickoffAt)}</span>
          </div>
          <div className="flex flex-col items-center gap-gutter-xs text-center">
            <Crest colors={m.away.colors} logo={m.away.logoUrl} />
            <span className="font-label text-label-sm text-dark-on-surface">{m.away.name}</span>
          </div>
        </div>
        {showEvents && (
          <div className="grid grid-cols-2 gap-gutter-md pt-gutter-xs border-t border-dark-outline-variant">
            {([['home', hg], ['away', ag]] as const).map(([side, goals]) => (
              <div key={side} className={`flex flex-col gap-gutter-xs ${side === 'away' ? 'items-end text-right' : ''}`}>
                <div className="flex items-center gap-gutter-xs">
                  <span className={`w-2.5 h-3.5 rounded-sm inline-block ${side === 'home' ? 'bg-dark-secondary' : 'bg-dark-error'}`} aria-hidden="true" />
                  <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">{String(goals.length).padStart(2, '0')}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Link>

      {m.tip ? (
        <div className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline px-gutter-md py-gutter-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-xs min-w-0">
              <Icon name="tips_and_updates" fill className="text-body-md text-dark-primary shrink-0" />
              <span className="font-label text-label-sm text-dark-on-surface-variant whitespace-nowrap">{m.retro ? 'Backtest:' : 'Tip:'}</span>
              <span className="font-label text-label-md text-dark-on-surface leading-tight">{m.tip.label}</span>
            </div>
            <OutcomeBadge outcome={m.tip.outcome} confidence={m.tip.confidence} />
          </div>
          <OddsLine odds={m.tip.odds} />
        </div>
      ) : (
        <div className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
          {m.analysis === 'no_pick' ? 'AI reviewed this match — no confident pick'
            : m.analysis === 'insufficient' ? 'Not enough form data to predict this match'
            : m.status === 'upcoming' ? 'AI review pending' : 'No pre-match AI pick'}
        </div>
      )}

      <footer className="flex items-center justify-center pt-gutter-xs mt-auto">
        <Link
          href={pro ? `${matchPath(m)}?tab=ai` : '/plans'}
          className={`inline-flex items-center justify-center gap-gutter-sm rounded-full px-gutter-lg py-2 font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary ${pro ? 'bg-ai-indigo text-on-ai-indigo hover:opacity-90' : 'bg-dark-primary text-dark-on-primary hover:bg-dark-secondary'}`}
        >
          <Icon name={pro ? 'auto_awesome' : 'lock'} className="text-body-md" />
          <span>Talk To AI</span>
          {!pro && <ProTag />}
        </Link>
      </footer>
    </article>
  );
}
