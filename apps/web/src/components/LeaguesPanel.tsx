'use client';
import { useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import type { League, ScorerRow, StandingRow } from '@/lib/types';
import { Crest, Empty, ErrorBox, LeagueMark, PlayerPhoto, Segmented, Spinner } from './ui';

export function LeaguesPanel({ title = 'Top Leagues', slug: forced, onSlug }: { title?: string; slug?: string | null; onSlug?: (s: string) => void }) {
  const { data: leagues } = useSWR<{ items: League[] }>('/leagues', fetcher);
  const [own, setOwn] = useState<string | null>(null);
  const slug = forced ?? own;
  const setSlug = (s: string) => { setOwn(s); onSlug?.(s); };
  const [view, setView] = useState<'standings' | 'scorers'>('standings');
  const active = slug ?? leagues?.items[0]?.slug ?? null;

  const standings = useSWR<{ items: StandingRow[] }>(active && view === 'standings' ? `/leagues/${active}/standings` : null, fetcher);
  const scorers = useSWR<{ items: ScorerRow[] }>(active && view === 'scorers' ? `/leagues/${active}/scorers` : null, fetcher);
  const cur = view === 'standings' ? standings : scorers;

  return (
    <section id="football-leagues" aria-labelledby="leagues-heading" className="flex flex-col gap-gutter-md">
      <div className="flex items-center justify-between gap-gutter-sm flex-wrap">
        <h2 id="leagues-heading" className="font-headline text-title-md text-dark-on-surface">{title}</h2>
        <Segmented label="League data view" value={view} onChange={setView}
          options={[{ value: 'standings', label: 'Standings' }, { value: 'scorers', label: 'Top Scorers' }]} />
      </div>
      <div className="flex items-center gap-gutter-xs overflow-x-auto pb-1 no-scrollbar" role="group" aria-label="Select football league">
        {leagues?.items.map((l) => (
          <button key={l.slug} aria-pressed={active === l.slug} onClick={() => setSlug(l.slug)}
            className={`rounded-full px-gutter-md py-1.5 font-label text-label-sm shrink-0 transition-colors duration-state-change ${active === l.slug ? 'bg-dark-primary text-dark-on-primary' : 'bg-dark-surface-container text-dark-on-surface-variant border border-dark-outline hover:text-dark-on-surface'}`}>
            <span className="inline-flex items-center gap-1.5"><LeagueMark league={l} className="w-4 h-4" />{l.name}</span>
          </button>
        ))}
      </div>

      <div className="rounded-lg bg-dark-surface-container border border-dark-outline overflow-hidden">
        {cur.error ? <div className="p-gutter-lg"><ErrorBox message="Couldn't load this table." onRetry={() => cur.mutate()} /></div>
          : !cur.data ? <Spinner />
          : cur.data.items.length === 0 ? <div className="p-gutter-lg"><Empty icon="leaderboard">No data for this league yet.</Empty></div>
          : view === 'standings' ? (
            <table className="w-full text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm">
                  <th scope="col" className="py-2.5 pl-gutter-lg pr-2 font-medium">#</th>
                  <th scope="col" className="py-2.5 px-2 font-medium">Club</th>
                  <th scope="col" className="py-2.5 px-2 font-medium text-right">P</th>
                  <th scope="col" className="py-2.5 px-2 font-medium text-right">GD</th>
                  <th scope="col" className="py-2.5 pl-2 pr-gutter-lg font-medium text-right">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dark-outline-variant font-body text-body-sm text-dark-on-surface">
                {standings.data!.items.map((r) => (
                  <tr key={r.club}>
                    <td className={`py-2.5 pl-gutter-lg pr-2 ${r.position <= 4 ? 'text-dark-primary' : 'text-dark-on-surface-variant'}`}>{r.position}</td>
                    <td className="py-2.5 px-2"><span className="inline-flex items-center gap-2"><Crest colors={{ primary: '#3B4252', secondary: '#E5E9F0' }} logo={r.logoUrl} size="sm" />{r.club}</span></td>
                    <td className="py-2.5 px-2 text-right text-dark-on-surface-variant">{r.played}</td>
                    <td className="py-2.5 px-2 text-right text-dark-on-surface-variant">{r.goalDiff > 0 ? `+${r.goalDiff}` : r.goalDiff}</td>
                    <td className="py-2.5 pl-2 pr-gutter-lg text-right font-semibold">{r.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm">
                  <th scope="col" className="py-2.5 pl-gutter-lg pr-2 font-medium">#</th>
                  <th scope="col" className="py-2.5 px-2 font-medium">Player</th>
                  <th scope="col" className="py-2.5 px-2 font-medium">Club</th>
                  <th scope="col" className="py-2.5 px-2 font-medium text-right">G</th>
                  <th scope="col" className="py-2.5 pl-2 pr-gutter-lg font-medium text-right">A</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dark-outline-variant font-body text-body-sm text-dark-on-surface">
                {scorers.data!.items.map((r) => (
                  <tr key={r.player}>
                    <td className="py-2.5 pl-gutter-lg pr-2 text-dark-primary">{r.position}</td>
                    <td className="py-2.5 px-2"><span className="inline-flex items-center gap-2"><PlayerPhoto src={r.photoUrl} name={r.player} />{r.player}</span></td>
                    <td className="py-2.5 px-2 text-dark-on-surface-variant"><span className="inline-flex items-center gap-2"><Crest colors={{ primary: '#3B4252', secondary: '#E5E9F0' }} logo={r.clubLogoUrl} size="sm" />{r.club}</span></td>
                    <td className="py-2.5 px-2 text-right font-semibold">{r.goals}</td>
                    <td className="py-2.5 pl-2 pr-gutter-lg text-right text-dark-on-surface-variant">{r.assists}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>
    </section>
  );
}
