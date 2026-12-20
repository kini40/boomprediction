import type { Metadata } from 'next';
import { HistoryView } from '@/components/HistoryView';
import { TrackBreakdown, type Breakdown } from '@/components/TrackBreakdown';
import { publicGet } from '@/lib/publicApi';
import { SITE } from '@/lib/site';

const title = 'Football Prediction Results & Track Record';
const description = `Every ${SITE.name} tip is kept and marked won or lost once the match ends. See the 30-day accuracy, win rate by market and competition, and recent results, with nothing removed.`;

export const metadata: Metadata = { title, description, alternates: { canonical: '/history' }, openGraph: { title, description, url: '/history' } };

/** The breakdown is page text for search engines, so it is built on the server and refreshed every ten minutes. */
export const revalidate = 600;

export default async function HistoryPage() {
  const breakdown = await publicGet<Breakdown>('/stats/breakdown');
  return <HistoryView breakdown={<TrackBreakdown data={breakdown} />} />;
}
