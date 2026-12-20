'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import type { Accuracy, Match } from '@/lib/types';
import { AppShell } from '@/components/AppShell';
import { Empty, ErrorBox, Icon, Spinner } from '@/components/ui';
import { matchPath } from '@/lib/matchPath';

export function HistoryView({ breakdown }: { breakdown?: ReactNode }) {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(t); }, [q]);

  const acc = useSWR<Accuracy>('/stats/accuracy', fetcher);
  const past = useSWR<{ items: Match[] }>(`/matches?status=ended&order=recent&limit=50${dq ? `&q=${encodeURIComponent(dq)}` : ''}`, fetcher, { keepPreviousData: true });
  const active = useSWR<{ total: number }>('/matches?status=live&limit=1', fetcher);
  const upcoming = useSWR<{ total: number }>('/matches?status=upcoming&limit=1', fetcher);
  const awaiting = (active.data?.total ?? 0) + (upcoming.data?.total ?? 0);

  return (
    <AppShell>
      <header className="px-page-margin lg:px-gutter-xl pt-gutter-xl pb-gutter-md flex flex-col">
        <span className="font-label text-label-sm text-dark-on-surface-variant">Track Record</span>
        <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-dark-on-surface tracking-tight">Premier Predictz History</h1>
      </header>
      <main className="px-page-margin lg:px-gutter-xl lg:max-w-4xl flex flex-col gap-gutter-lg pb-gutter-xl">
        <section aria-label="AI accuracy summary" className="grid grid-cols-2 gap-gutter-md">
          <div className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">30-Day Accuracy</span>
            <span className="font-display text-headline-lg-mobile text-dark-success tabular-nums">{acc.data?.accuracy30d != null ? `${acc.data.accuracy30d}%` : '—'}</span>
          </div>
          <div className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">Verified Picks</span>
            <span className="font-display text-headline-lg-mobile text-dark-on-surface tabular-nums">{acc.data?.verifiedPicks ?? '—'}</span>
          </div>
        </section>

        {breakdown}

        <form role="search" onSubmit={(e) => e.preventDefault()} className="w-full flex items-center gap-gutter-sm rounded-DEFAULT bg-dark-surface-container border border-dark-outline px-gutter-lg py-2.5 focus-within:border-dark-primary transition-colors">
          <Icon name="search" className="text-title-md text-dark-on-surface-variant" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search past tournaments" placeholder="Football League, NBA, IPL..."
            className="w-full bg-transparent border-none p-0 font-body text-body-md text-dark-on-surface placeholder:text-dark-on-surface-variant focus:ring-0" />
        </form>

        <section aria-labelledby="history-tournaments" className="flex flex-col gap-gutter-md">
          <h2 id="history-tournaments" className="font-headline text-title-md text-dark-on-surface">Tournaments &amp; Past Picks</h2>
          {past.error ? <ErrorBox message={(past.error as Error).message} onRetry={() => past.mutate()} />
            : !past.data ? <Spinner />
            : past.data.items.length === 0 ? <Empty icon="history">{dq ? `No past picks match "${dq}".` : 'No finished matches yet.'}</Empty>
            : (
              <div className="flex flex-col gap-gutter-md">
                {past.data.items.map((m) => {
                  const t = m.tip;
                  const settled = t && t.outcome !== 'pending';
                  return (
                    <Link key={m.id} href={matchPath(m)} className="w-full rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex items-center justify-between gap-gutter-md hover:bg-dark-surface-container-high transition-colors">
                      <div className="flex flex-col gap-gutter-xs min-w-0">
                        <h3 className="font-headline text-title-md text-dark-on-surface truncate">{m.home.name} vs {m.away.name}</h3>
                        <p className="font-body text-body-sm text-dark-on-surface-variant tabular-nums">
                          {m.league.name} · {t ? `AI Pick: ${t.label} (${t.confidence}%)` : 'No AI pick'} · FT {m.homeScore} : {m.awayScore}
                        </p>
                      </div>
                      {settled
                        ? <span className={`inline-flex items-center rounded-full px-gutter-md py-1 font-label text-label-sm shrink-0 ${t!.outcome === 'won' ? 'bg-dark-success-container text-dark-on-success-container' : 'bg-dark-error-container text-dark-on-error-container'}`}>{t!.outcome === 'won' ? 'Correct' : 'Wrong'}</span>
                        : <Icon name="chevron_right" className="text-title-md text-dark-on-surface-variant" />}
                    </Link>
                  );
                })}
              </div>
            )}
          {awaiting > 0 && (
            <Link href="/" className="w-full rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex items-center justify-between gap-gutter-md hover:bg-dark-surface-container-high transition-colors">
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-title-md text-dark-on-surface">Today&apos;s Matches</h3>
                <p className="font-body text-body-sm text-dark-on-surface-variant tabular-nums">{awaiting} active predictions awaiting full-time</p>
              </div>
              <Icon name="chevron_right" className="text-title-md text-dark-on-surface-variant" />
            </Link>
          )}
        </section>
      </main>
    </AppShell>
  );
}
