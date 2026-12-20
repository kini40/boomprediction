import type { MetadataRoute } from 'next';
import { LEGAL } from '@/lib/legal';
import { allIntlPaths } from '@/lib/i18n';
import { matchPath } from '@/lib/matchPath';
import { publicGet } from '@/lib/publicApi';
import { ACCA_PAGE, DATE_PAGES, DAY_PAGES, LEAGUE_PAGES, LEGAL_PAGES, MARKET_PAGES, SITE } from '@/lib/site';
import type { Match, PostListItem } from '@/lib/types';

// Built on request: at build time there is no database, so a prebuilt copy would have no matches or articles in it.
export const dynamic = 'force-dynamic';

const DAY_MS = 86_400_000;

/** The latest of some dates, or undefined when there are none: a page with nothing to go on gets no <lastmod>, never an invented one. */
function latest(dates: (string | null | undefined)[]): Date | undefined {
  const times = dates.filter((d): d is string => !!d).map((d) => new Date(d).getTime()).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)) : undefined;
}
const changed = (ms: Match[]) => latest(ms.map((m) => m.changedAt));

/** A <lastmod> only when the page's date is known. */
const mod = (d: Date | undefined) => (d ? { lastModified: d } : {});

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, upcoming, played] = await Promise.all([
    publicGet<{ items: PostListItem[] }>('/posts?limit=50'),
    publicGet<{ items: Match[] }>('/matches?status=upcoming,live&limit=500'),
    publicGet<{ items: Match[] }>('/matches?status=ended&order=recent&limit=200'),
  ]);
  const football = (r: { items: Match[] } | null) => (r?.items ?? []).filter((m) => m.sport === 'football');
  const coming = football(upcoming), done = football(played), matches = [...coming, ...done];
  const articles = posts?.items ?? [];

  // Each listing page changes when the matches on it do (a new prediction, a result); articles change when they are edited.
  const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  const onDay = (offset: number) => coming.filter((m) => { const t = new Date(m.kickoffAt).getTime(); return t >= today + offset * DAY_MS && t < today + (offset + 1) * DAY_MS; });
  const lastPost = latest(articles.map((p) => p.updatedAt));

  return [
    { url: `${SITE.url}/`, ...mod(latest([changed(coming)?.toISOString(), lastPost?.toISOString()])), changeFrequency: 'daily', priority: 1 },
    ...DATE_PAGES.map((d) => ({ url: `${SITE.url}/${d.slug}`, ...mod(changed(onDay(d.offset))), changeFrequency: 'hourly' as const, priority: 1 })),
    ...LEAGUE_PAGES.map((l) => ({ url: `${SITE.url}/${l.slug}`, ...mod(changed(coming.filter((m) => m.league.slug === l.leagueSlug))), changeFrequency: 'daily' as const, priority: 0.9 })),
    ...MARKET_PAGES.map((p) => ({ url: `${SITE.url}/${p.slug}`, ...mod(changed(coming.filter((m) => m.tip && p.markets.includes(m.tip.market)))), changeFrequency: 'daily' as const, priority: 0.9 })),
    { url: `${SITE.url}/${ACCA_PAGE.slug}`, changeFrequency: 'daily' as const, priority: 0.9 },
    ...DAY_PAGES.map((d) => ({ url: `${SITE.url}/${d.slug}`, ...mod(changed(coming.filter((m) => new Date(m.kickoffAt).getUTCDay() === d.weekday))), changeFrequency: 'daily' as const, priority: 0.8 })),
    ...allIntlPaths().map((path) => ({ url: `${SITE.url}${path}`, changeFrequency: 'daily' as const, priority: 0.8 })),
    { url: `${SITE.url}/history`, ...mod(changed(done)), changeFrequency: 'daily', priority: 0.7 },
    { url: `${SITE.url}/blog`, ...mod(lastPost), changeFrequency: 'weekly', priority: 0.7 },
    ...matches.map((m) => ({
      url: `${SITE.url}${matchPath(m)}`,
      lastModified: new Date(m.changedAt),
      changeFrequency: (m.status === 'ended' ? 'monthly' : 'hourly') as 'monthly' | 'hourly', priority: m.status === 'ended' ? 0.4 : 0.7,
    })),
    ...articles.map((p) => ({
      url: `${SITE.url}/blog/${p.slug}`, ...mod(latest([p.updatedAt, p.publishedAt])), changeFrequency: 'monthly' as const, priority: 0.6,
    })),
    ...LEGAL_PAGES.map((p) => ({ url: `${SITE.url}/${p.slug}`, ...mod(latest([LEGAL[p.slug]?.updated])), changeFrequency: 'monthly' as const, priority: p.slug === 'about' || p.slug === 'advertise' ? 0.5 : 0.3 })),
  ];
}
