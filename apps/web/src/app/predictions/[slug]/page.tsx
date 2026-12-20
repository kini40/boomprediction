import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { MatchCenter } from '@/components/MatchCenter';
import { JsonLd } from '@/components/SeoSections';
import { matchSlug, refFromSlug } from '@/lib/matchPath';
import { matchSeo } from '@/lib/matchSeo';
import { publicGet } from '@/lib/publicApi';
import type { Insights, Match, MatchAnalysis } from '@/lib/types';

/** Built on first visit, then refreshed at most every five minutes. The live score is refreshed in the browser. */
export const revalidate = 300;

type Props = { params: Promise<{ slug: string }> };

// `stored=1`: these reads use what is already in the database and never ask the data provider for anything.
const load = cache(async (slug: string) => {
  const ref = refFromSlug(slug);
  return ref ? (await publicGet<{ match: Match }>(`/matches/ref/${ref}`))?.match ?? null : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = await load((await params).slug);
  if (!m) return { title: 'Match not found', robots: { index: false } };
  const { title, description, path } = matchSeo(m);
  return { title, description, alternates: { canonical: path }, openGraph: { type: 'website', title, description, url: path }, twitter: { card: 'summary_large_image', title, description } };
}

export default async function PredictionPage({ params }: Props) {
  const { slug } = await params;
  const m = await load(slug);
  if (!m) notFound();
  if (slug !== matchSlug(m)) permanentRedirect(`/predictions/${matchSlug(m)}`); // a team was renamed, or the address was typed by hand
  const [insights, analysis] = await Promise.all([
    publicGet<Insights>(`/matches/${m.id}/insights?stored=1`),
    publicGet<MatchAnalysis>(`/matches/${m.id}/analysis?stored=1`),
  ]);
  const fallback: Record<string, unknown> = { [`/matches/${m.id}`]: { match: m } };
  if (insights) fallback[`/matches/${m.id}/insights`] = insights;
  if (analysis) fallback[`/matches/${m.id}/analysis?as=free`] = analysis;
  return (
    <>
      <JsonLd data={matchSeo(m).jsonLd} />
      <MatchCenter id={m.id} fallback={fallback} />
    </>
  );
}
