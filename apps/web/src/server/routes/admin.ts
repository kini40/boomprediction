import { z } from 'zod';
import { requireAdmin as guard } from '../auth';
import { ahead, ago, batch, DAY, iso, isForeignKeyViolation, list, query, queryOne, run, type Statement } from '../db';
import { config, env } from '../env';
import { json, noContent, type Router } from '../http';
import { AppError, badRequest, notFound } from '../lib/errors';
import { CATEGORIES } from '../lib/categories';
import { MARKETS, evaluateRow, marketsForSport, type Market } from '../lib/markets';
import { makeExcerpt, plainText, readMinutes, sanitizeArticleHtml, UPLOAD_PREFIX } from '../lib/sanitize';
import crypto from 'node:crypto';
import { uniquePostSlug } from '../lib/slug';
import { ACTIVE_SUB_SQL, getSubscription, isActive, type SubscriptionRow } from '../lib/subscription';
import { aiMode } from '../services/ai';
import { startJob } from '../services/jobs';
import { listMatches } from '../services/matches';
import { postListDTO, postMetrics, relatedMatches } from '../services/posts';
import { stopRenewal } from '../services/paystack';
import { subscriptionDTO } from '../services/users';
import { adminTrebles, clearCard, dayMatches, saveCard } from '../services/trebles';

const uuid = z.object({ id: z.string().uuid() });
const outcomeEnum = z.enum(['pending', 'won', 'lost']);

const urlOrUpload = z
  .string()
  .max(500)
  .refine((u) => u.startsWith(UPLOAD_PREFIX) || /^https:\/\//.test(u), 'Must be an https URL or an uploaded image');

const postInput = z.object({
  title: z.string().trim().min(3).max(160),
  category: z.enum(CATEGORIES),
  status: z.enum(['draft', 'published']),
  excerpt: z.string().trim().max(300).optional(),
  /** The advertiser's name for a paid post; empty or missing for an ordinary one. */
  sponsor: z.string().trim().max(80).nullable().optional(),
  coverUrl: urlOrUpload.nullable().optional(),
  bodyHtml: z.string().max(200_000),
  metrics: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(30),
        value: z.string().trim().min(1).max(20),
        tone: z.enum(['primary', 'default', 'success']).default('default'),
      }),
    )
    .max(6)
    .default([]),
  relatedMatchIds: z.array(z.string().uuid()).max(6).default([]),
});

// Image types we accept, detected from magic bytes (never from the client's filename or MIME).
function sniffImage(buf: Uint8Array): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  const text = (from: number, to: number) => String.fromCharCode(...buf.subarray(from, to));
  if (buf[0] === 0x89 && text(1, 4) === 'PNG') return { ext: 'png', mime: 'image/png' };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  if (text(0, 4) === 'GIF8') return { ext: 'gif', mime: 'image/gif' };
  return null;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const tooLarge = () => new AppError(413, 'FILE_TOO_LARGE', 'File exceeds 5MB');

export default function adminRoutes(r: Router) {
  const opts = { guard };

  // ---------------------------------------------------------------- KPIs
  r.get('/admin/kpis', async () => {
    const week = ago(7 * DAY), month = ago(30 * DAY), twoMonths = ago(60 * DAY);
    const [posts, reads, subs, acc] = await Promise.all([
      queryOne<{ published: number; week: number }>(`
        SELECT count(*) FILTER (WHERE status = 'published') AS published,
               count(*) FILTER (WHERE status = 'published' AND published_at > ?) AS week
        FROM posts`, [week]),
      queryOne<{ total: number; last30: number; prev30: number }>(`
        SELECT count(*) AS total,
               count(*) FILTER (WHERE created_at > ?1) AS last30,
               count(*) FILTER (WHERE created_at <= ?1 AND created_at > ?2) AS prev30
        FROM post_reads`, [month, twoMonths]),
      queryOne<{ pro: number }>(`
        SELECT count(*) AS pro
        FROM subscriptions s WHERE ${ACTIVE_SUB_SQL}`, [iso()]),
      queryOne<{ won: number; settled: number }>(`
        SELECT count(*) FILTER (WHERE tip_outcome = 'won') AS won, count(*) AS settled
        FROM matches m WHERE status = 'ended' AND tip_outcome <> 'pending' AND kickoff_at > ?
          AND (m.predicted_at IS NULL OR m.predicted_at <= m.kickoff_at)`, [month]),
    ]);
    const prev = reads!.prev30;
    return {
      publishedPosts: { value: posts!.published, delta: posts!.week },
      totalReads: {
        value: reads!.total,
        deltaPct: prev > 0 ? Math.round(((reads!.last30 - prev) / prev) * 1000) / 10 : null,
      },
      proSubscribers: { value: subs!.pro },
      accuracy30d: {
        value: acc!.settled ? Math.round((acc!.won / acc!.settled) * 1000) / 10 : null,
        picks: acc!.settled,
      },
    };
  }, opts);

  // --------------------------------------------------------------- Posts
  r.get('/admin/posts', async ({ query: input }) => {
    const q = z.object({ q: z.string().max(80).optional() }).parse(input).q;
    const rows = await query(
      `SELECT p.*, (SELECT count(*) FROM post_reads r WHERE r.post_id = p.id) AS reads
       FROM posts p
       WHERE (?1 IS NULL OR instr(lower(p.title), lower(?1)) > 0)
       ORDER BY p.updated_at DESC LIMIT 100`,
      [q || null]);
    return { items: rows.map((r) => ({ ...postListDTO(r), status: r.status, reads: r.reads, updatedAt: r.updated_at })) };
  }, opts);

  r.get('/admin/posts/:id', async ({ params }) => {
    const { id } = uuid.parse(params);
    const post = await queryOne('SELECT * FROM posts WHERE id = ?', [id]);
    if (!post) throw notFound('Post not found');
    return {
      post: {
        ...postListDTO(post), status: post.status, bodyHtml: post.body_html, metrics: postMetrics(post),
        relatedMatchIds: (await relatedMatches(post.id)).map((m) => m.id),
      },
    };
  }, opts);

  async function writePost(id: string | null, body: z.infer<typeof postInput>, author: { id: string; name: string }) {
    const html = sanitizeArticleHtml(body.bodyHtml);
    if (body.status === 'published' && plainText(html).length < 1) {
      throw badRequest('A published post needs body text', 'EMPTY_BODY');
    }
    const excerpt = body.excerpt || makeExcerpt(html);
    const fields = [body.title, body.category, body.status, excerpt, body.coverUrl ?? null, html,
      JSON.stringify(body.metrics), readMinutes(html), body.sponsor || null];
    const postId = id ?? crypto.randomUUID();
    const now = iso();
    let save: Statement;
    if (id) {
      if (!(await queryOne('SELECT 1 AS n FROM posts WHERE id = ?', [id]))) throw notFound('Post not found');
      const slug = await uniquePostSlug(body.title, id);
      save = [
        `UPDATE posts SET title=?2, category=?3, status=?4, excerpt=?5, cover_url=?6, body_html=?7, metrics=?8,
           read_minutes=?9, sponsor=?10, slug = CASE WHEN published_at IS NULL THEN ?11 ELSE slug END,
           published_at = CASE WHEN ?4 = 'published' THEN COALESCE(published_at, ?12) ELSE published_at END,
           updated_at = ?12
         WHERE id = ?1 RETURNING *`,
        [postId, ...fields, slug, now]];
    } else {
      const slug = await uniquePostSlug(body.title);
      save = [
        `INSERT INTO posts (id,title,category,status,excerpt,cover_url,body_html,metrics,read_minutes,sponsor,slug,
           author_id,author_name,author_title,published_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,'Premier Predictz Editorial', CASE WHEN ?4 = 'published' THEN ?14 END)
         RETURNING *`,
        [postId, ...fields, slug, author.id, author.name, now]];
    }
    const related = [...new Set(body.relatedMatchIds)];
    try {
      const [saved] = await batch([
        save,
        ['DELETE FROM post_matches WHERE post_id = ?', [postId]],
        ['INSERT INTO post_matches (post_id, match_id, sort) SELECT ?, value, key FROM json_each(?)', [postId, list(related)]],
      ]);
      return saved.rows[0];
    } catch (e) {
      if (isForeignKeyViolation(e)) throw badRequest('Unknown related match', 'UNKNOWN_MATCH');
      throw e;
    }
  }

  r.post('/admin/posts', async ({ body, auth }) => {
    const row = await writePost(null, postInput.parse(body), auth);
    return json({ post: { ...postListDTO(row), status: row.status } }, 201);
  }, opts);

  r.put('/admin/posts/:id', async ({ params, body, auth }) => {
    const { id } = uuid.parse(params);
    const row = await writePost(id, postInput.parse(body), auth);
    return { post: { ...postListDTO(row), status: row.status } };
  }, opts);

  r.delete('/admin/posts/:id', async ({ params }) => {
    const { id } = uuid.parse(params);
    await run('DELETE FROM posts WHERE id = ?', [id]);
    return noContent();
  }, opts);

  // --------------------------------------------------------------- Media
  r.post('/admin/media', async ({ req }) => {
    if (Number(req.headers.get('content-length') ?? 0) > MAX_UPLOAD_BYTES + 4096) throw tooLarge();
    const form = await req.formData().catch(() => null);
    const file = form?.get('file');
    if (!file || typeof file === 'string') throw badRequest('Attach an image in the "file" field', 'NO_FILE');
    if (file.size > MAX_UPLOAD_BYTES) throw tooLarge();
    const buf = new Uint8Array(await file.arrayBuffer());
    const kind = sniffImage(buf);
    if (!kind) throw badRequest('Only PNG, JPEG, WEBP or GIF images are allowed', 'BAD_IMAGE');
    const name = `${crypto.randomBytes(16).toString('hex')}.${kind.ext}`;
    await env().MEDIA.put(`uploads/${name}`, buf, { httpMetadata: { contentType: kind.mime } });
    return json({ url: `${UPLOAD_PREFIX}${name}`, mime: kind.mime, size: buf.length }, 201);
  }, { guard, rawBody: true });

  // ------------------------------------------------------ Matches & tips
  r.get('/admin/matches', async ({ query: input }) => {
    const q = z
      .object({
        q: z.string().max(80).optional(),
        status: z.enum(['upcoming', 'live', 'ended']).optional(),
        limit: z.coerce.number().int().min(1).max(100).default(50),
        offset: z.coerce.number().int().min(0).default(0),
      })
      .parse(input);
    const { items, total } = await listMatches({ ...q, order: 'recent' });
    return { items, total };
  }, opts);

  const matchPatch = z.object({
    status: z.enum(['upcoming', 'live', 'ended']).optional(),
    homeScore: z.number().int().min(0).max(999).nullable().optional(),
    awayScore: z.number().int().min(0).max(999).nullable().optional(),
    clock: z.string().trim().max(30).nullable().optional(),
    outcome: outcomeEnum.optional(),
  });

  // Pull fresh fixtures, tables and scorers from the football data provider now (runs in the background).
  r.post('/admin/sync', async () => json({ started: await startJob('full') }, 202), opts);

  /** The tip's result for a match in the given state, unless the editor set one. */
  const settle = (market: Market | undefined, m: {
    status: string; home_score: number; away_score: number;
    ht_home_score?: number | null; ht_away_score?: number | null; corners_home?: number | null; corners_away?: number | null;
    corners_ht_home?: number | null; corners_ht_away?: number | null;
  }) => {
    if (m.status !== 'ended' || !market) return 'pending';
    const won = evaluateRow(market, m);
    return won === null ? 'pending' : won ? 'won' : 'lost';
  };
  const selectedTip = (matchId: string) =>
    queryOne<{ market: Market; confidence: number }>(
      'SELECT market, confidence FROM match_predictions WHERE match_id = ? AND is_selected = 1', [matchId]);

  r.patch('/admin/matches/:id', async ({ params, body }) => {
    const { id } = uuid.parse(params);
    const b = matchPatch.parse(body);
    const cur = await queryOne<any>('SELECT * FROM matches WHERE id = ?', [id]);
    if (!cur) throw notFound('Match not found');
    const status = b.status ?? cur.status;
    const home = b.homeScore !== undefined ? b.homeScore : cur.home_score;
    const away = b.awayScore !== undefined ? b.awayScore : cur.away_score;
    if (status === 'ended' && (home == null || away == null)) {
      throw badRequest('An ended match needs both scores', 'SCORES_REQUIRED');
    }
    // Scores / status changed: recompute the tip result unless the editor set one explicitly.
    const outcome = b.outcome ?? settle((await selectedTip(id))?.market, { ...cur, status, home_score: home, away_score: away });
    await run(
      'UPDATE matches SET status=?, home_score=?, away_score=?, clock=?, tip_outcome=?, updated_at=? WHERE id=?',
      [status, home, away, b.clock !== undefined ? b.clock : cur.clock, outcome, iso(), id]);
    const { items } = await listMatches({ ids: [id], limit: 1 });
    return { match: items[0] };
  }, opts);

  const tipBody = z
    .object({
      market: z.enum(MARKETS).optional(),
      confidence: z.number().int().min(1).max(99).optional(),
      outcome: outcomeEnum.optional(),
    })
    .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

  r.put('/admin/matches/:id/tip', async ({ params, body }) => {
    const { id } = uuid.parse(params);
    const b = tipBody.parse(body);
    const m = await queryOne<any>('SELECT sport, status, home_score, away_score, ht_home_score, ht_away_score, corners_home, corners_away, corners_ht_home, corners_ht_away FROM matches WHERE id = ?', [id]);
    if (!m) throw notFound('Match not found');
    const current = await selectedTip(id);
    const market = b.market ?? current?.market;
    if (!market) throw badRequest('Pick a market for this match first', 'MARKET_REQUIRED');
    if (!marketsForSport(m.sport).includes(market)) {
      throw badRequest(`Market "${market}" is not available for ${m.sport}`, 'BAD_MARKET');
    }
    const writes: Statement[] = [];
    if (b.market || b.confidence != null) {
      const existing = await queryOne<{ confidence: number }>(
        'SELECT confidence FROM match_predictions WHERE match_id = ? AND market = ?', [id, market]);
      const confidence = b.confidence ?? existing?.confidence;
      if (confidence == null) throw badRequest('Confidence is required for a new market', 'CONFIDENCE_REQUIRED');
      writes.push(
        ['UPDATE match_predictions SET is_selected = 0 WHERE match_id = ? AND is_selected = 1', [id]],
        [`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES (?,?,?,1)
          ON CONFLICT (match_id, market) DO UPDATE SET confidence = excluded.confidence, is_selected = 1`, [id, market, confidence]],
      );
    }
    writes.push(['UPDATE matches SET tip_outcome = ?, updated_at = ? WHERE id = ?', [b.outcome ?? settle(market, m), iso(), id]]);
    await batch(writes);
    const { items } = await listMatches({ ids: [id], limit: 1 });
    return { match: items[0] };
  }, opts);

  // ------------------------------------------------- Weekend trebles and doubles
  const dateParam = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-19') });

  // The coming weekends: each Saturday and Sunday with the admin's card (or "auto"/"hidden") and the automatic pick.
  r.get('/admin/trebles', async () => ({ days: await adminTrebles() }), opts);

  // The football matches kicking off that day, with what the model rates and the bookmakers price, to build legs from.
  r.get('/admin/trebles/:date/matches', async ({ params }) => ({ items: await dayMatches(dateParam.parse(params).date) }), opts);

  // Set the day's card: { mode: 'custom', title?, legs: [{ matchId, market, price }] } (two legs or three) or { mode: 'hidden' }.
  r.put('/admin/trebles/:date', async ({ params, body, auth }) => {
    const { date } = dateParam.parse(params);
    await saveCard(date, body, auth.id);
    return { days: (await adminTrebles()).filter((d) => d.date === date) };
  }, opts);

  // Back to the automatic pick for that day.
  r.delete('/admin/trebles/:date', async ({ params }) => {
    await clearCard(dateParam.parse(params).date);
    return noContent();
  }, opts);

  // --------------------------------------------------------- Users & Pro
  const userRow = (u: any) => ({
    id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.created_at,
    isPro: u.sub_id ? isActive(u) : false,
    subscription: u.sub_id ? subscriptionDTO(u as SubscriptionRow) : null,
  });

  r.get('/admin/users', async ({ query: input }) => {
    const q = z
      .object({
        q: z.string().max(80).optional(),
        limit: z.coerce.number().int().min(1).max(100).default(50),
        offset: z.coerce.number().int().min(0).default(0),
      })
      .parse(input);
    const rows = await query(
      `SELECT u.id, u.name, u.email, u.role, u.created_at, s.id AS sub_id, s.plan_interval, s.status, s.source,
              s.current_period_end, s.cancel_at_period_end
       FROM users u LEFT JOIN subscriptions s ON s.user_id = u.id
       WHERE (?1 IS NULL OR instr(lower(u.name), lower(?1)) > 0 OR instr(lower(u.email), lower(?1)) > 0)
       ORDER BY u.created_at DESC LIMIT ?2 OFFSET ?3`,
      [q.q || null, q.limit, q.offset]);
    const total = await queryOne<{ n: number; pro: number }>(
      `SELECT count(*) AS n, count(*) FILTER (WHERE ${ACTIVE_SUB_SQL}) AS pro
       FROM users u LEFT JOIN subscriptions s ON s.user_id = u.id`, [iso()]);
    return { items: rows.map(userRow), total: total!.n, proMembers: total!.pro };
  }, opts);

  const grantBody = z.object({
    interval: z.enum(['monthly', 'yearly']).default('monthly'),
    days: z.number().int().min(1).max(3650).nullable().optional(),
  });

  const requireUser = async (id: string) => {
    if (!(await queryOne('SELECT 1 AS n FROM users WHERE id = ?', [id]))) throw notFound('User not found');
  };
  const proState = async (id: string) => {
    const sub = await getSubscription(id);
    return { isPro: isActive(sub), subscription: subscriptionDTO(sub) };
  };

  r.post('/admin/users/:id/pro', async ({ params, body }) => {
    const { id } = uuid.parse(params);
    const b = grantBody.parse(body ?? {});
    await requireUser(id);
    await run(
      `INSERT INTO subscriptions (user_id, plan_interval, status, source, current_period_end)
       VALUES (?, ?, 'active', 'admin', ?)
       ON CONFLICT (user_id) DO UPDATE SET plan_interval = excluded.plan_interval, status = 'active', source = 'admin',
         current_period_end = excluded.current_period_end, cancel_at_period_end = 0, one_time = 0, updated_at = ?`,
      [id, b.interval, b.days ? ahead(b.days * DAY) : null, iso()]);
    return proState(id);
  }, opts);

  r.delete('/admin/users/:id/pro', async ({ params }) => {
    const { id } = uuid.parse(params);
    await requireUser(id);
    await stopRenewal(id);
    const now = iso();
    await run(`UPDATE subscriptions SET status = 'revoked', current_period_end = ?1, updated_at = ?1 WHERE user_id = ?2`, [now, id]);
    return proState(id);
  }, opts);

  // ------------------------------------------------------ AI model stats
  r.get('/admin/model-stats', async () => {
    const rows = await query<{ market: Market; confidence: number; tip_outcome: string }>(`
      SELECT p.market, p.confidence, m.tip_outcome
      FROM matches m JOIN match_predictions p ON p.match_id = m.id AND p.is_selected = 1
      WHERE m.status = 'ended' AND m.tip_outcome <> 'pending'`);
    let brier = 0, won = 0;
    const by = new Map<string, { picks: number; won: number }>();
    for (const r of rows) {
      const y = r.tip_outcome === 'won' ? 1 : 0;
      brier += (r.confidence / 100 - y) ** 2;
      won += y;
      const e = by.get(r.market) ?? { picks: 0, won: 0 };
      e.picks++; e.won += y; by.set(r.market, e);
    }
    return {
      version: config.AI_MODEL_VERSION,
      assistantMode: aiMode(),
      assistantModel: aiMode() === 'claude' ? config.AI_MODEL : null,
      settledPicks: rows.length,
      accuracy: rows.length ? Math.round((won / rows.length) * 1000) / 10 : null,
      brierScore: rows.length ? Math.round((brier / rows.length) * 1000) / 1000 : null,
      byMarket: [...by.entries()]
        .map(([market, v]) => ({ market, picks: v.picks, accuracy: Math.round((v.won / v.picks) * 1000) / 10 }))
        .sort((a, b) => b.picks - a.picks),
    };
  }, opts);
}
