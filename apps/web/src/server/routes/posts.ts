import { z } from 'zod';
import { authenticate as guard, optionalAuth } from '../auth';
import { query, queryOne, run } from '../db';
import { noContent, type Router } from '../http';
import { notFound } from '../lib/errors';
import { markSponsoredLinks, postListDTO, postMetrics, relatedMatches } from '../services/posts';

const slugParam = z.object({ slug: z.string().min(1).max(120) });

async function publishedId(slug: string): Promise<string> {
  const post = await queryOne<{ id: string }>(`SELECT id FROM posts WHERE slug = ? AND status = 'published'`, [slug]);
  if (!post) throw notFound('Article not found');
  return post.id;
}

export default function postRoutes(r: Router) {
  r.get('/posts', async ({ query: input }) => {
    const { limit, offset } = z
      .object({
        limit: z.coerce.number().int().min(1).max(50).default(10),
        offset: z.coerce.number().int().min(0).default(0),
      })
      .parse(input);
    const rows = await query(
      `SELECT * FROM posts WHERE status = 'published' ORDER BY published_at DESC LIMIT ? OFFSET ?`, [limit, offset]);
    return { items: rows.map(postListDTO) };
  });

  r.get('/posts/:slug', async ({ params, auth }) => {
    const { slug } = slugParam.parse(params);
    const post = await queryOne(`SELECT * FROM posts WHERE slug = ? AND status = 'published'`, [slug]);
    if (!post) throw notFound('Article not found');
    const bookmarked = auth
      ? !!(await queryOne('SELECT 1 AS n FROM bookmarks WHERE user_id = ? AND post_id = ?', [auth.id, post.id]))
      : false;
    const more = await query(
      `SELECT * FROM posts WHERE status = 'published' AND id <> ? ORDER BY published_at DESC LIMIT 3`, [post.id]);
    return {
      post: {
        ...postListDTO(post),
        bodyHtml: post.sponsor?.trim() ? markSponsoredLinks(post.body_html) : post.body_html,
        metrics: postMetrics(post),
        bookmarked,
        relatedMatches: await relatedMatches(post.id),
        moreInsights: more.map(postListDTO),
      },
    };
  }, { guard: optionalAuth });

  // One read per user per post per day (unique index), so refreshes don't inflate the count.
  r.post('/posts/:slug/read', async ({ params, auth }) => {
    const id = await publishedId(slugParam.parse(params).slug);
    await run('INSERT INTO post_reads (post_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING', [id, auth.id]);
    return noContent();
  }, { guard });

  r.put('/posts/:slug/bookmark', async ({ params, auth }) => {
    const id = await publishedId(slugParam.parse(params).slug);
    await run('INSERT INTO bookmarks (user_id, post_id) VALUES (?, ?) ON CONFLICT DO NOTHING', [auth.id, id]);
    return noContent();
  }, { guard });

  r.delete('/posts/:slug/bookmark', async ({ params, auth }) => {
    const { slug } = slugParam.parse(params);
    await run('DELETE FROM bookmarks WHERE user_id = ? AND post_id = (SELECT id FROM posts WHERE slug = ?)', [auth.id, slug]);
    return noContent();
  }, { guard });
}
