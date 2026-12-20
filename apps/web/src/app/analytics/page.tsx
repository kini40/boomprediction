'use client';
import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import type { Performance } from '@/lib/types';
import { AppShell, PageHeader } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { RateBars, WeeklyColumns } from '@/components/Charts';
import { ProLock } from '@/components/ProLock';
import { Empty, ErrorBox, Segmented, Spinner } from '@/components/ui';

const CARD = 'rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md';
/** Below this a percentage mostly reflects chance. */
const FEW = 30;

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className={CARD}>
      <span className="font-label text-label-sm text-dark-on-surface-variant">{label}</span>
      <span className="font-display text-headline-lg text-dark-on-surface tabular-nums">{value}</span>
      {note && <span className="font-label text-label-sm text-dark-on-surface-variant">{note}</span>}
    </div>
  );
}

function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={CARD}>
      <div><h2 className="font-headline text-title-md text-dark-on-surface">{title}</h2>{note && <p className="font-body text-body-sm text-dark-on-surface-variant">{note}</p>}</div>
      {children}
    </section>
  );
}

export default function AnalyticsPage() {
  const { user, ready } = useAuth();
  const [days, setDays] = useState<'30' | '90' | '365'>('90');
  const { data, error, mutate } = useSWR<Performance>(ready ? `/stats/performance?days=${days}&as=${user?.isPro ? 'pro' : 'free'}` : null, fetcher, { keepPreviousData: true });
  const s = data?.summary;

  return (
    <AppShell>
      <PageHeader title="Analytics" back="/" />
      <main className="px-page-margin lg:px-gutter-xl lg:max-w-4xl flex flex-col gap-gutter-lg pb-gutter-xl">
        <p className="font-body text-body-sm text-dark-on-surface-variant">How published tips have done. Only tips made before kickoff and since settled are counted. <Link href="/history" className="text-dark-primary hover:underline">See each pick</Link></p>
        <Segmented label="Period" value={days} onChange={setDays} options={[{ value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: '365', label: '1 year' }]} />
        {error ? <ErrorBox message={error.message} onRetry={() => void mutate()} /> : !s ? <Spinner /> : !s.settled ? <Empty icon="query_stats">No settled tips in this period yet.</Empty> : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-gutter-md">
              <Tile label="Hit rate" value={`${Math.round((s.won / s.settled) * 100)}%`} note={s.settled < FEW ? 'Few tips so far: read loosely' : undefined} />
              <Tile label="Settled tips" value={String(s.settled)} note={`${s.won} came in`} />
              {s.statedAverage != null && <Tile label="Average confidence given" value={`${Math.round(s.statedAverage)}%`} note="Close to the hit rate is good" />}
            </div>
            {data.detail ? (
              <>
                <Block title="Week by week"><WeeklyColumns weeks={data.detail.weeks} /></Block>
                <Block title="By confidence" note="Whether an 80% tip really comes in more often than a 60% one."><RateBars rows={data.detail.bands} /></Block>
                <Block title="By market"><RateBars rows={data.detail.markets} /></Block>
                <Block title="By competition" note="The 15 with the most settled tips. Small numbers say little."><RateBars rows={data.detail.leagues} /></Block>
              </>
            ) : ready && (
              <ProLock title="Performance analytics" returnTo="/analytics" points={['Week-by-week hit rate', 'Whether stated confidence matches what happens', 'Results by market and by competition', 'Up to a year of history']} />
            )}
            <p className="font-label text-label-sm text-dark-on-surface-variant">Past results do not promise future ones.</p>
          </>
        )}
      </main>
    </AppShell>
  );
}
