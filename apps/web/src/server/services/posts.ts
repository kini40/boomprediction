import { query } from '../db';
import { CATEGORY_SHORT } from '../lib/categories';
import { listMatches } from './matches';

export function postListDTO(r: any) {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    category: r.category,
    categoryShort: (CATEGORY_SHORT as Record<string, string>)[r.category] ?? r.category,
    excerpt: r.excerpt,
    coverUrl: r.cover_url,
    readMinutes: r.read_minutes,
    publishedAt: r.published_at,
    updatedAt: r.updated_at,
    author: { name: r.author_name, title: r.author_title },
    sponsor: (r.sponsor as string | null)?.trim() || null,
  };
}

/** In a sponsored post every link to another site says so to search engines: the sanitizer gives those links exactly this rel. */
export const markSponsoredLinks = (html: string) => html.replaceAll('rel="noopener noreferrer nofollow"', 'rel="sponsored noopener noreferrer nofollow"');

export const postMetrics = (r: any): unknown[] => JSON.parse(r.metrics);

export async function relatedMatches(postId: string) {
  const ids = await query<{ match_id: string }>(
    'SELECT match_id FROM post_matches WHERE post_id = ? ORDER BY sort', [postId]);
  if (!ids.length) return [];
  const { items } = await listMatches({ ids: ids.map((i) => i.match_id), limit: 20 });
  const order = new Map(ids.map((r, i) => [r.match_id, i]));
  return items.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}
