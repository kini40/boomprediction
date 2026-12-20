import { notFound, permanentRedirect } from 'next/navigation';
import { matchPath } from '@/lib/matchPath';
import { publicGet } from '@/lib/publicApi';
import type { Match } from '@/lib/types';

/** The old address of a match page (/matches/<id>) forwards to its readable one, keeping a chosen tab. */
export default async function OldMatchAddress({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const { tab } = await searchParams;
  const m = /^[0-9a-f-]{36}$/.test(id) ? (await publicGet<{ match: Match }>(`/matches/${id}?stored=1`))?.match : null;
  if (!m) notFound();
  permanentRedirect(`${matchPath(m)}${tab && /^[a-z]+$/.test(tab) ? `?tab=${tab}` : ''}`);
}
