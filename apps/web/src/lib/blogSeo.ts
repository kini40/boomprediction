import { SITE } from './site';
import type { PostListItem } from './types';

const cut = (s: string, n = 158) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

/** Plain text of an article's HTML, for a description when the author wrote no excerpt. */
const plain = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Title, description and address for one article. Each is that article's own, never the home page's. */
export function postSeo(p: PostListItem, bodyHtml = '') {
  const path = `/blog/${p.slug}`;
  const description = cut(p.excerpt.trim() || plain(bodyHtml) || `${p.title} – an article from ${SITE.name}.`);
  return { title: p.title, description, path };
}
