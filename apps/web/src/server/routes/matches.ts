import { z } from 'zod';
import { authIfSent } from '../auth';
import { query, queryOne } from '../db';
import type { Router } from '../http';
import { notFound } from '../lib/errors';
import { canUse } from '../lib/entitlements';
import { SPORTS } from '../lib/markets';
import { ensureMatchDetail } from '../services/footballSync';
import { getInsights } from '../services/insights';
import { getMatchAnalysis } from '../services/matchAnalysis';
import { accuracySnapshot, getMatchDetail, listLeagueGroups, listMatches } from '../services/matches';
import { performance, publicBreakdown } from '../services/performance';
import { weekendTrebles } from '../services/trebles';

const listQuery = z.object({
  sport: z.enum(SPORTS).optional(),
  status: z.string().regex(/^(upcoming|live|ended)(,(upcoming|live|ended))*$/).optional(),
  league: z.string().max(60).optional(),
  q: z.string().max(80).optional(),
  settled: z.enum(['true', 'false']).optional(),
  order: z.enum(['feed', 'recent', 'league', 'picks']).optional(),
  minConfidence: z.coerce.number().int().min(1).max(99).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(30),
  offset: z.coerce.number().int().min(0).default(0),
});

export default function matchRoutes(r: Router) {
  // Only matches that carry a prediction are ever shown to the public.
  const filterFrom = (q: z.infer<typeof listQuery>) => ({
    sport: q.sport, status: q.status, leagueSlug: q.league, q: q.q, settled: q.settled === 'true',
    hasTip: true, minConfidence: q.minConfidence, from: q.from, to: q.to,
  });

  r.get('/matches', async ({ query: input }) => {
    const q = listQuery.parse(input);
    const { items, total } = await listMatches({ ...filterFrom(q), order: q.order, limit: q.limit, offset: q.offset });
    return { items, total, limit: q.limit, offset: q.offset };
  });

  // Competitions that have predicted matches under the same filters (home page dropdown headers).
  r.get('/matches/groups', async ({ query: input }) => {
    const q = listQuery.parse(input);
    return { items: await listLeagueGroups(filterFrom(q)) };
  });

  // `stored=1` is for the pages the server builds for search engines: they read what is already stored and never
  // make the provider download anything, however many of them are crawled.
  const stored = z.object({ stored: z.literal('1').optional() });

  async function detail(id: string, fresh: boolean) {
    if (fresh) await ensureMatchDetail(id); // live / just-finished games: refresh events, line-ups, stats on demand
    const m = await getMatchDetail(id);
    if (!m) throw notFound('Match not found');
    return { match: m };
  }

  r.get('/matches/:id', async ({ params, query: input }) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(params);
    return detail(id, !stored.parse(input).stored);
  });

  // A match by the first eight characters of its id, as used in the readable page addresses.
  r.get('/matches/ref/:ref', async ({ params }) => {
    const { ref } = z.object({ ref: z.string().regex(/^[0-9a-f]{8}$/) }).parse(params);
    const row = await queryOne<{ id: string }>('SELECT id FROM matches WHERE id >= ?1 AND id < ?2 LIMIT 1', [ref, `${ref}~`]);
    if (!row) throw notFound('Match not found');
    return detail(row.id, false);
  });

  // Form, head-to-head, recent matches and a written preview (public, like the rest of the match page).
  r.get('/matches/:id/insights', async ({ params, query: input }) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(params);
    const insights = await getInsights(id, !stored.parse(input).stored);
    if (!insights) throw notFound('Match not found');
    return insights;
  });

  // Expected goals, likely scores, explanation, table positions, team news. The score grid and ratings are Pro.
  r.get('/matches/:id/analysis', async ({ params, auth, query: input }) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(params);
    const analysis = await getMatchAnalysis(id, await canUse(auth, 'scoreGrid'), !stored.parse(input).stored);
    if (!analysis) throw notFound('Match not found');
    return analysis;
  }, { guard: authIfSent });

  // How tips have done. The totals are free; the breakdowns are Pro.
  r.get('/stats/performance', async ({ query: input, auth }) => {
    const { days } = z.object({ days: z.coerce.number().int().refine((d) => [30, 90, 365].includes(d)).default(90) }).parse(input);
    return performance(days, await canUse(auth, 'performanceAnalytics'));
  }, { guard: authIfSent });

  // Saturday and Sunday trebles: three priced picks in one market each.
  r.get('/trebles', async () => ({ items: await weekendTrebles() }));

  // Win rate by market and competition over the last 90 days (public: it is part of the track record).
  r.get('/stats/breakdown', async () => publicBreakdown());

  // Track record: accuracy over the last 30 days and lifetime settled picks.
  r.get('/stats/accuracy', async () => accuracySnapshot());

  // The model's nightly retraining history (what was learned each night and the published record afterwards).
  r.get('/stats/model-runs', async () => ({
    items: (await query(
      `SELECT ran_at, trigger, new_results, leagues, held_out, brier_raw, brier_cal, rho, repredicted, accuracy_30d,
              settled_30d, pruned, db_bytes
         FROM model_runs ORDER BY ran_at DESC, id DESC LIMIT 30`)).map((r) => ({
      ranAt: r.ran_at, trigger: r.trigger, newResults: r.new_results, leagues: r.leagues, heldOut: r.held_out,
      brierRaw: r.brier_raw, brierCalibrated: r.brier_cal, rho: r.rho, repredicted: r.repredicted,
      accuracy30d: r.accuracy_30d, settled30d: r.settled_30d, prunedRows: r.pruned,
      databaseMB: r.db_bytes == null ? null : Math.round(r.db_bytes / 1048576),
    })),
  }));
}
