'use client';
import Link from 'next/link';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import { matchPath } from '@/lib/matchPath';
import type { TrebleDict } from '@/lib/i18n/types';
import type { Treble } from '@/lib/types';
import { Icon } from './ui';

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

const kickoff = (iso: string, d?: TrebleDict) => {
  if (d) {
    const at = new Date(iso);
    return fill(d.kickOff, {
      date: at.toLocaleDateString(d.locale, { weekday: 'long', day: 'numeric', month: 'long' }),
      time: at.toLocaleTimeString(d.locale, { hour: '2-digit', minute: '2-digit' }),
    });
  }
  const d0 = new Date(iso);
  return `${d0.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} at ${d0.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

const WORDS = ['', '', 'both', 'all three'];
/** "Double" for two legs; the automatic treble keeps its "Multiple" headline. */
const headline = (t: Treble, d?: TrebleDict) => {
  if (t.title) return t.title;
  if (!d) return `${t.market} ${t.legs.length === 2 ? 'Double' : 'Multiple'}`;
  return fill(d.headline, { kind: t.legs.length === 2 ? d.double : d.multiple, market: d.families[t.market] ?? t.market });
};

/** `d` is a translation: without it the card is in English. */
function Card({ t, d }: { t: Treble; d?: TrebleDict }) {
  return (
    <article className="rounded-DEFAULT bg-dark-surface-container-high border border-dark-outline flex flex-col">
      <header className="p-gutter-md flex flex-col gap-gutter-xs border-b border-dark-outline">
        <div className="flex items-start justify-between gap-gutter-sm">
          <div className="min-w-0">
            <p className="font-label text-label-sm text-dark-on-surface-variant">{d ? d.days[t.day as 'Saturday' | 'Sunday'] ?? t.day : t.day}{t.league ? ` ${t.league}` : ''}</p>
            <h3 className="font-headline text-title-md text-dark-on-surface leading-snug">{headline(t, d)}</h3>
          </div>
          <span className="shrink-0 rounded-full bg-dark-primary px-gutter-md py-1 font-display text-label-lg text-dark-on-primary tabular-nums">@ {t.odds.toFixed(2)}</span>
        </div>
        <p className="font-label text-label-sm text-dark-on-surface-variant">{d ? kickoff(t.kickoffAt, d) : `Kick off ${kickoff(t.kickoffAt)}`}</p>
      </header>
      <ul className="divide-y divide-dark-outline-variant">
        {t.legs.map((l) => (
          <li key={l.matchId} className="px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-md">
            <div className="min-w-0">
              <Link href={matchPath({ id: l.matchId, kickoffAt: l.kickoffAt, home: { name: l.home }, away: { name: l.away } })}
                className="block font-label text-label-md text-dark-on-surface hover:text-dark-primary truncate">{l.home} v {l.away}</Link>
              <span className="block font-body text-body-sm text-dark-on-surface-variant">{d ? d.markets[l.market] ?? l.label : l.label}{l.confidence != null ? ` · ${d ? fill(d.confidence, { n: l.confidence }) : `${l.confidence}% confidence`}` : ''}</span>
            </div>
            <span className="shrink-0 font-label text-label-lg text-dark-on-surface tabular-nums">{l.price.toFixed(2)}</span>
          </li>
        ))}
      </ul>
      <footer className="p-gutter-md border-t border-dark-outline">
        <p className="font-label text-label-sm text-dark-on-surface-variant text-pretty">
          {d
            ? <>{t.chance != null ? fill(t.legs.length === 2 ? d.chanceBoth : d.chanceAll, { pct: t.chance }) : ''}{t.legs.length === 2 ? d.lossDouble : d.lossTreble}</>
            : <>{t.chance != null ? `Chance ${WORDS[t.legs.length] ?? 'all'} win: ${t.chance}%. ` : ''}A {t.legs.length === 2 ? 'double' : 'treble'} loses if any leg loses. Prices are the best on offer and move; 18+, play responsibly.</>}
        </p>
      </footer>
    </article>
  );
}

/** Saturday and Sunday trebles. Renders nothing until there are three priced picks to show. */
export function TrebleCards({ variant, dict }: { variant: 'panel' | 'section'; dict?: TrebleDict }) {
  const { data } = useSWR<{ items: Treble[] }>('/trebles', fetcher);
  if (!data || data.items.length === 0) return null;
  const panel = variant === 'panel';
  return (
    <section id="weekend-trebles" aria-label={dict?.title ?? 'Weekend trebles'}
      className={`flex flex-col gap-gutter-md ${panel ? 'rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg' : ''}`}>
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <Icon name="stacked_bar_chart" fill className="text-title-md text-dark-primary" />
          <h2 className="font-headline text-title-md text-dark-on-surface">{data.items.some((t) => t.legs.length === 2) ? (dict?.titleWithDoubles ?? 'Weekend Trebles & Doubles') : (dict?.title ?? 'Weekend Trebles')}</h2>
        </div>
        <span className="font-label text-label-sm text-dark-on-surface-variant">{dict?.satSun ?? 'Sat & Sun'}</span>
      </div>
      <div className="flex flex-col gap-gutter-md">{data.items.map((t) => <Card key={t.id} t={t} d={dict} />)}</div>
    </section>
  );
}
