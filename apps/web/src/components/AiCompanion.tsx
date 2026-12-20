'use client';
import Link from 'next/link';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import type { Match } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { Icon } from './ui';
import { matchPath } from '@/lib/matchPath';

/** Desktop right-rail teaser: the model's strongest open picks + the last verified result. */
export function AiCompanion() {
  const { user } = useAuth();
  const pro = !!user?.isPro;
  const open = useSWR<{ items: Match[] }>('/matches?status=upcoming&limit=30', fetcher);
  const last = useSWR<{ items: Match[] }>('/matches?settled=true&order=recent&limit=1', fetcher);
  const top = (open.data?.items ?? []).filter((m) => m.tip).sort((a, b) => b.tip!.confidence - a.tip!.confidence).slice(0, 2);
  const verified = last.data?.items[0];

  return (
    <aside aria-label="Live AI Match Companion" className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md">
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <Icon name="auto_awesome" fill className="text-title-md text-dark-primary" />
          <h2 className="font-headline text-title-md text-dark-on-surface">AI Match Companion</h2>
        </div>
        <span className="rounded-sm bg-dark-primary text-dark-on-primary px-1.5 py-0.5 font-label text-label-sm">PRO</span>
      </div>

      {!pro && (
        <div className="rounded-DEFAULT bg-dark-primary-container border border-dark-primary px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
          <span className="font-label text-label-sm text-dark-on-primary-container">Premium Feature</span>
          <Link href="/plans" className="rounded-full bg-dark-primary text-dark-on-primary px-gutter-md py-0.5 font-label text-label-sm">Upgrade</Link>
        </div>
      )}

      <Link href={pro ? '/ai' : '/plans'} className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline p-gutter-md hover:border-dark-primary transition-colors">
        <p className="font-body text-body-sm text-dark-on-surface text-balance">Which teams have the highest AI win probability today?</p>
      </Link>

      <div className="flex flex-col gap-gutter-sm tabular-nums">
        {top.length === 0 && <p className="font-label text-label-sm text-dark-on-surface-variant">No open picks right now.</p>}
        {top.map((m) => (
          <Link key={m.id} href={matchPath(m)} className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline p-gutter-md flex items-center justify-between gap-gutter-sm hover:border-dark-primary transition-colors">
            <span className="font-label text-label-md text-dark-on-surface truncate">{m.home.name} vs {m.away.name}</span>
            <span className="font-label text-label-sm text-dark-success shrink-0">{m.tip!.confidence}% {m.tip!.label}</span>
          </Link>
        ))}
      </div>

      {verified?.tip && (
        <div className={`rounded-DEFAULT border px-gutter-md py-gutter-sm flex items-center gap-gutter-sm ${verified.tip.outcome === 'won' ? 'bg-dark-success-container border-dark-success text-dark-on-success-container' : 'bg-dark-error-container border-dark-error text-dark-on-error-container'}`}>
          <Icon name={verified.tip.outcome === 'won' ? 'check_circle' : 'cancel'} fill className="text-body-md" />
          <span className="font-label text-label-sm">Last pick verified: {verified.tip.outcome === 'won' ? 'Won' : 'Lost'}</span>
        </div>
      )}
    </aside>
  );
}
