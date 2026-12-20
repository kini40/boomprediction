'use client';
import { useRef, useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import { useCloseOnOutsideClick } from '@/lib/hooks';
import type { LeagueGroup, Match } from '@/lib/types';
import { MatchCard } from './MatchCard';
import { ErrorBox, Icon, LeagueMark, Spinner } from './ui';

/** One competition as a collapsible row; its matches are only fetched once it is opened. */
export function LeagueDropdown({ group, query }: { group: LeagueGroup; query: URLSearchParams }) {
  const [open, setOpen] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  useCloseOnOutsideClick(card, open, () => setOpen(false));
  const p = new URLSearchParams(query);
  p.set('league', group.slug);
  p.set('limit', '100');
  const { data, error, mutate } = useSWR<{ items: Match[] }>(open ? `/matches?${p}` : null, fetcher, { refreshInterval: 30_000 });
  const panel = `league-${group.id}`;

  return (
    <div ref={card} className="rounded-lg bg-dark-surface-container border border-dark-outline overflow-hidden">
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-gutter-md px-gutter-lg py-gutter-md text-left hover:bg-dark-surface-container-high transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary">
        <LeagueMark league={group} className="w-6 h-6" />
        <span className="flex-1 min-w-0">
          <span className="block font-headline text-title-sm text-dark-on-surface truncate">{group.name}</span>
          {group.country && group.country !== 'World' && <span className="block font-label text-label-sm text-dark-on-surface-variant truncate">{group.country}</span>}
        </span>
        {group.live > 0 && <span className="rounded-full bg-dark-primary-container text-dark-on-primary-container px-gutter-sm py-0.5 font-label text-label-sm">{group.live} live</span>}
        <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums whitespace-nowrap">{group.matches} {group.matches === 1 ? 'prediction' : 'predictions'}</span>
        <Icon name={open ? 'expand_less' : 'expand_more'} className="text-title-md text-dark-on-surface-variant" />
      </button>
      {open && (
        <div id={panel} className="border-t border-dark-outline p-gutter-md">
          {error ? <ErrorBox message="Couldn't load these matches." onRetry={() => mutate()} />
            : !data ? <Spinner label="Loading matches" />
            : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:max-xl:grid-cols-1 gap-gutter-md items-stretch">
                {data.items.map((m) => <MatchCard key={m.id} match={m} showLeague={false} />)}
              </div>
            )}
        </div>
      )}
    </div>
  );
}
