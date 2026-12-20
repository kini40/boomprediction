import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { AppShell } from '@/components/AppShell';
import { BookmarkButton } from '@/components/BlogActions';
import { JsonLd } from '@/components/SeoSections';
import { SponsoredNotice, SponsoredTag } from '@/components/Sponsored';
import { Icon, OutcomeBadge } from '@/components/ui';
import { assetUrl } from '@/lib/api';
import { postSeo } from '@/lib/blogSeo';
import { matchPath } from '@/lib/matchPath';
import { publicGet } from '@/lib/publicApi';
import { SITE } from '@/lib/site';
import type { Match, Metric, PostDetail } from '@/lib/types';

/** Built on the server for search engines (the article text is in the first response), then refreshed at most every five minutes. */
export const revalidate = 300;

type Props = { params: Promise<{ slug: string }> };

const load = cache(async (slug: string) => (await publicGet<{ post: PostDetail }>(`/posts/${encodeURIComponent(slug)}`))?.post ?? null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).slug);
  if (!p) return { title: 'Article not found', robots: { index: false } };
  const { title, description, path } = postSeo(p, p.bodyHtml);
  const images = p.coverUrl ? [{ url: assetUrl(p.coverUrl) }] : undefined;
  return {
    title, description, alternates: { canonical: path },
    openGraph: { type: 'article', title, description, url: path, publishedTime: p.publishedAt ?? undefined, modifiedTime: p.updatedAt, authors: [p.author.name], images },
    twitter: { card: images ? 'summary_large_image' : 'summary', title, description, images },
  };
}

const TONE: Record<string, string> = { primary: 'text-dark-primary', success: 'text-dark-success', default: 'text-dark-on-surface' };
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit', timeZone: 'UTC' }) : '');

function Metrics({ items }: { items: Metric[] }) {
  if (!items.length) return null;
  return (
    <section aria-label="Tactical metrics" className="grid grid-cols-3 sm:gap-gutter-md gap-gutter-sm tabular-nums">
      {items.map((m) => (
        <div key={m.label} className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-dark-on-surface-variant">{m.label}</span>
          <span className={`font-display text-headline-lg-mobile sm:text-headline-lg ${TONE[m.tone ?? 'default']}`}>{m.value}</span>
        </div>
      ))}
    </section>
  );
}

function Related({ matches }: { matches: Match[] }) {
  return (
    <aside aria-label="Related AI Match Picks" className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md">
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm"><Icon name="auto_awesome" fill className="text-title-md text-dark-primary" /><h2 className="font-headline text-title-md text-dark-on-surface">Related AI Picks</h2></div>
        <span className="font-label text-label-sm text-dark-on-surface-variant">{matches.length} {matches.length === 1 ? 'match' : 'matches'}</span>
      </div>
      {matches.map((m) => (
        <Link key={m.id} href={matchPath(m)} className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline p-gutter-md flex flex-col gap-gutter-sm hover:border-dark-primary transition-colors">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-lg text-dark-on-surface truncate">{m.home.name} vs {m.away.name}</span>
            <span className="font-label text-label-sm text-dark-on-surface-variant shrink-0">{m.league.name}</span>
          </div>
          {m.tip && (
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-sm text-dark-on-surface-variant flex items-center gap-gutter-xs"><Icon name="tips_and_updates" fill className="text-body-md text-dark-primary" />{m.tip.label}</span>
              <OutcomeBadge outcome={m.tip.outcome} confidence={m.tip.confidence} />
            </div>
          )}
        </Link>
      ))}
    </aside>
  );
}

export default async function BlogArticlePage({ params }: Props) {
  const { slug } = await params;
  const p = await load(slug);
  if (!p) notFound();
  const { description, path } = postSeo(p, p.bodyHtml);

  return (
    <AppShell>
      <JsonLd data={{
        '@context': 'https://schema.org', '@type': 'Article', headline: p.title, description, mainEntityOfPage: `${SITE.url}${path}`,
        datePublished: p.publishedAt ?? undefined, dateModified: p.updatedAt, articleSection: p.category,
        author: { '@type': 'Person', name: p.author.name }, publisher: { '@type': 'Organization', name: SITE.name, url: SITE.url },
        ...(p.coverUrl ? { image: new URL(assetUrl(p.coverUrl), SITE.url).href } : {}),
      }} />
      <header className="px-page-margin lg:px-gutter-xl pt-gutter-xl lg:pt-gutter-lg pb-gutter-md lg:pb-gutter-lg lg:border-b lg:border-dark-outline flex items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-md min-w-0">
          <Link href="/blog" aria-label="All articles" className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-dark-surface-container text-dark-on-surface border border-dark-outline hover:bg-dark-surface-container-high shrink-0">
            <Icon name="arrow_back" className="text-title-md" />
          </Link>
          <div className="flex flex-col min-w-0">
            <span className="font-label text-label-sm text-dark-on-surface-variant hidden lg:block">Premier Predictz Editorial</span>
            <Link href="/blog" className="font-headline text-headline-lg-mobile lg:text-headline-lg text-dark-on-surface truncate">Premier Predictz Insights</Link>
          </div>
        </div>
        <BookmarkButton slug={p.slug} />
      </header>

      <main className="px-page-margin lg:p-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start pb-gutter-xl">
        <article className="lg:col-span-8 min-w-0 flex flex-col gap-gutter-lg lg:rounded-lg lg:bg-dark-surface-container lg:border lg:border-dark-outline lg:p-gutter-xl">
          {p.coverUrl && <div className="rounded-lg overflow-hidden border border-dark-outline"><img src={assetUrl(p.coverUrl)} alt={p.title} className="w-full aspect-[2/1] object-cover object-center" /></div>}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <span className="flex items-center gap-gutter-xs">
              <span className="rounded-sm bg-dark-primary-container text-dark-on-primary-container px-2.5 py-0.5 font-label text-label-sm">{p.category}</span>
              {p.sponsor && <SponsoredTag />}
            </span>
            <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">
              <time dateTime={p.publishedAt ?? undefined}>{fmt(p.publishedAt)}</time> · {p.readMinutes} min read
            </span>
          </div>
          {p.sponsor && <SponsoredNotice sponsor={p.sponsor} />}
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-dark-on-surface text-balance leading-tight">{p.title}</h1>
          <div className="flex items-center gap-gutter-sm pb-gutter-md border-b border-dark-outline-variant">
            <span className="w-9 h-9 rounded-full bg-dark-surface-container-high border border-dark-outline flex items-center justify-center text-dark-primary"><Icon name="analytics" fill className="text-title-md" /></span>
            <div className="flex flex-col"><span className="font-label text-label-md text-dark-on-surface">{p.author.name}</span><span className="font-body text-body-sm text-dark-on-surface-variant">{p.author.title}</span></div>
          </div>
          <Metrics items={p.metrics} />
          <div className="prose-premierpredictz max-w-prose" dangerouslySetInnerHTML={{ __html: p.bodyHtml }} />
        </article>

        <div className="lg:col-span-4 flex flex-col gap-gutter-xl">
          {p.relatedMatches.length > 0 && <Related matches={p.relatedMatches} />}
          {p.moreInsights.length > 0 && (
            <section aria-label="More insights" className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md">
              <h2 className="font-headline text-title-md text-dark-on-surface">More Insights</h2>
              {p.moreInsights.map((m) => (
                <Link key={m.id} href={`/blog/${m.slug}`} className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline p-gutter-md flex flex-col gap-gutter-xs hover:border-dark-primary transition-colors">
                  <span className="font-label text-label-sm text-dark-on-surface-variant">{m.sponsor ? 'Sponsored · ' : ''}{m.categoryShort} · {m.readMinutes} min read</span>
                  <span className="font-headline text-label-lg text-dark-on-surface leading-snug">{m.title}</span>
                </Link>
              ))}
              <Link href="/blog" className="font-label text-label-sm text-dark-primary hover:underline">All articles</Link>
            </section>
          )}
        </div>
      </main>
    </AppShell>
  );
}
