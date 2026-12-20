import type { Metadata } from 'next';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { JsonLd } from '@/components/SeoSections';
import { SponsoredTag } from '@/components/Sponsored';
import { Icon } from '@/components/ui';
import { assetUrl } from '@/lib/api';
import { publicGet } from '@/lib/publicApi';
import { SITE } from '@/lib/site';
import type { PostListItem } from '@/lib/types';

const title = 'Football Betting Guides & Prediction Insights';
const description = `Articles from the ${SITE.name} editorial team on football betting markets, reading a prediction’s confidence rating, and getting more from the tips, in plain language.`;

export const metadata: Metadata = { title, description, alternates: { canonical: '/blog' }, openGraph: { type: 'website', title, description, url: '/blog' }, twitter: { card: 'summary', title, description } };

/**
 * Built on the server for search engines, on each request: at build time there is no database, so a prebuilt copy of this page
 * would say "no articles" until it was next refreshed (the sitemap is built the same way, for the same reason).
 */
export const dynamic = 'force-dynamic';

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

export default async function BlogIndexPage() {
  const data = await publicGet<{ items: PostListItem[] }>('/posts?limit=50');
  const posts = data?.items ?? [];
  return (
    <AppShell>
      <JsonLd data={{
        '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description, url: `${SITE.url}/blog`,
        mainEntity: { '@type': 'ItemList', itemListElement: posts.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE.url}/blog/${p.slug}`, name: p.title })) },
      }} />
      <header className="px-page-margin lg:px-gutter-xl pt-gutter-xl lg:pt-gutter-lg pb-gutter-md lg:pb-gutter-lg lg:border-b lg:border-dark-outline flex flex-col gap-gutter-xs">
        <span className="font-label text-label-sm text-dark-on-surface-variant">{SITE.name} Editorial</span>
        <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-dark-on-surface text-balance">Football Betting Guides &amp; Prediction Insights</h1>
        <p className="font-body text-body-md text-dark-on-surface-variant text-pretty max-w-prose">{description}</p>
      </header>
      <main className="px-page-margin lg:p-gutter-xl pb-gutter-xl">
        {posts.length === 0 ? (
          <p className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg font-body text-body-md text-dark-on-surface-variant">No articles published yet. Please check back soon.</p>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-lg">
            {posts.map((p) => (
              <li key={p.id}>
                <Link href={`/blog/${p.slug}`} className="h-full overflow-hidden flex flex-col rounded-lg bg-dark-surface-container border border-dark-outline hover:border-dark-primary transition-colors">
                  {p.coverUrl && <img src={assetUrl(p.coverUrl)} alt="" loading="lazy" className="w-full aspect-[2/1] object-cover object-center" />}
                  <div className="p-gutter-lg flex flex-col gap-gutter-xs">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="flex items-center gap-gutter-xs">
                        <span className="rounded-sm bg-dark-primary-container text-dark-on-primary-container px-2 py-0.5 font-label text-label-sm">{p.categoryShort}</span>
                        {p.sponsor && <SponsoredTag />}
                      </span>
                      <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">{p.readMinutes} min read</span>
                    </div>
                    <h2 className="font-headline text-title-md text-dark-on-surface leading-snug">{p.title}</h2>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">{p.excerpt}</p>
                    <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums flex items-center gap-gutter-xs">
                      <Icon name="schedule" className="text-body-md" /><time dateTime={p.publishedAt ?? undefined}>{fmt(p.publishedAt)}</time> · {p.author.name}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </AppShell>
  );
}
