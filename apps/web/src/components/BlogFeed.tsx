'use client';
import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { assetUrl, fetcher } from '@/lib/api';
import { feedLabels, splitFeed } from '@/lib/blogFeed';
import type { PostListItem } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { SponsoredTag } from './Sponsored';
import { Button, Empty, Icon, Spinner } from './ui';

const TONE: Record<string, string> = {
  'Tactical': 'bg-dark-primary-container text-dark-on-primary-container',
  'AI Model': 'bg-dark-success-container text-dark-on-success-container',
};
const tone = (c: string) => TONE[c] ?? 'bg-dark-surface-container-high text-dark-on-surface-variant';

function Card({ p, compact }: { p: PostListItem; compact: boolean }) {
  return (
    <Link href={`/blog/${p.slug}`}
      className={`overflow-hidden flex flex-col border border-dark-outline hover:border-dark-primary transition-colors duration-state-change ease-state-change ${compact ? 'rounded-DEFAULT bg-dark-surface-container-low' : 'rounded-lg bg-dark-surface-container'}`}>
      {p.coverUrl && <img src={assetUrl(p.coverUrl)} alt="" loading="lazy" className="w-full aspect-[2/1] object-cover object-center" />}
      <div className={`flex flex-col gap-gutter-xs ${compact ? 'p-gutter-md' : 'p-gutter-lg'}`}>
        <div className="flex items-center justify-between gap-gutter-sm">
          <span className="flex items-center gap-gutter-xs">
            <span className={`rounded-sm px-2 py-0.5 font-label text-label-sm ${tone(p.categoryShort)}`}>{p.categoryShort}</span>
            {p.sponsor && <SponsoredTag />}
          </span>
          <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">{p.readMinutes} min read</span>
        </div>
        <h3 className={`font-headline text-dark-on-surface leading-snug ${compact ? 'text-label-lg' : 'text-title-md'}`}>{p.title}</h3>
        {!compact && <p className="font-body text-body-sm text-dark-on-surface-variant">{p.excerpt}</p>}
      </div>
    </Link>
  );
}

/** The newest few articles, and the older ones behind a button so the page stays short. */
function Articles({ items, variant, expanded, onToggle }: { items: PostListItem[]; variant: 'panel' | 'section'; expanded: boolean; onToggle: () => void }) {
  const { shown, later, hidden } = splitFeed(items, variant, expanded);
  const panel = variant === 'panel';
  const listId = `blog-more-${variant}`;
  return (
    <div className="flex flex-col gap-gutter-md">
      {shown.map((p) => <Card key={p.id} p={p} compact={panel} />)}
      {later.length > 0 && <div id={listId} className="flex flex-col gap-gutter-md">{later.map((p) => <Card key={p.id} p={p} compact={panel} />)}</div>}
      {hidden > 0 && (
        <Button variant="secondary" size="sm" onClick={onToggle} aria-expanded={expanded} aria-controls={expanded ? listId : undefined} className="self-center">
          {feedLabels(variant, expanded)}
          <Icon name={expanded ? 'expand_less' : 'expand_more'} className="text-title-md" />
        </Button>
      )}
    </div>
  );
}

/**
 * Premier Predictz Insights feed. `variant="panel"` is the desktop right-rail card (under the AI Match Companion);
 * `variant="section"` is the mobile block that sits below Top Leagues.
 */
export function BlogFeed({ variant }: { variant: 'panel' | 'section' }) {
  const { user } = useAuth();
  const { data, error } = useSWR<{ items: PostListItem[] }>('/posts?limit=6', fetcher);
  const panel = variant === 'panel';
  const [expanded, setExpanded] = useState(false);

  const body = error ? <Empty icon="cloud_off">Couldn&apos;t load articles.</Empty>
    : !data ? <Spinner />
    : data.items.length === 0 ? <Empty icon="article">No articles published yet.</Empty>
    : <Articles items={data.items} variant={variant} expanded={expanded} onToggle={() => setExpanded((v) => !v)} />;

  return (
    <section id="blog-insights" aria-label="Premier Predictz Insights"
      className={`flex flex-col gap-gutter-md ${panel ? 'rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg' : ''}`}>
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <Icon name="article" fill className="text-title-md text-dark-primary" />
          <h2 className="font-headline text-title-md text-dark-on-surface">Premier Predictz Insights</h2>
        </div>
        {panel && user?.role === 'admin'
          ? <Link href="/admin" className="font-label text-label-sm text-dark-primary hover:underline">Write Post</Link>
          : <span className="font-label text-label-sm text-dark-on-surface-variant">Editorial</span>}
      </div>
      {body}
    </section>
  );
}
