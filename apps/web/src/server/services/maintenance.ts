import { ago, batch, DAY, iso, queryOne, type Statement } from '../db';
import { env } from '../env';
import { PUBLISHED_LEAGUE_IDS } from '../lib/publishedLeagues';

/**
 * How long each kind of data is kept. Nothing here is needed after its window: the app shows recent matches, the ratings
 * fade old results (half-life 200 days), and cached provider data is simply downloaded again if it is ever needed.
 * Run nightly after the retrain; keeps the database at a steady size instead of growing for ever.
 */
export const RETENTION = {
  /** Market rows other than the published tip, once a match has ended this long ago (the tip and its outcome stay). */
  otherMarketsDays: 30,
  /** Bookmaker prices and their history, events, line-ups, injuries and statistics of a finished match. */
  matchDetailDays: 90,
  /** Finished matches and their published tips (the track record). */
  matchDays: 730,
  /** Results behind the team ratings; at a 200-day half-life a result this old counts for about 6%. */
  trainingResultDays: 800,
  /** Form / head-to-head downloads not refreshed for this long (teams no longer on the fixture list). */
  insightsDays: 60,
  /** Sign-in codes and tokens, after they have expired. */
  authDays: 7,
  /** AI request records (the limits only need today's). */
  aiUsageDays: 90,
  notificationDays: 60,
  recentlyViewedDays: 90,
} as const;

interface Rule { name: string; table: string; where: string; params: unknown[] }
const before = (days: number) => ago(days * DAY);
const ended = (days: number) => ({
  where: `match_id IN (SELECT id FROM matches WHERE status = 'ended' AND kickoff_at < ?)`, params: [before(days)],
});

/** In order: a rule may depend on the ones before it (past_results keeps whatever insights_sync still points at). */
function rules(): Rule[] {
  const otherMarkets = ended(RETENTION.otherMarketsDays);
  const detail = () => ended(RETENTION.matchDetailDays);
  // Competition ids are integer constants, safe to inline.
  const published = PUBLISHED_LEAGUE_IDS.join(',');
  return [
    { name: 'other market rows of old matches', table: 'match_predictions', where: `is_selected = 0 AND ${otherMarkets.where}`, params: otherMarkets.params },
    { name: 'odds of old matches', table: 'match_odds', ...detail() },
    { name: 'odds history of old matches', table: 'odds_history', ...detail() },
    { name: 'injury lists of old matches', table: 'match_injuries', ...detail() },
    { name: 'events of old matches', table: 'match_events', ...detail() },
    { name: 'line-ups of old matches', table: 'match_lineups', ...detail() },
    { name: 'statistics of old matches', table: 'match_stats', ...detail() },
    // Competitions we no longer publish for: whatever is not a settled, published tip goes. Settled tips stay (they are
    // the public record) and leave with the two-year rule below.
    { name: 'matches of competitions we do not publish (settled tips are kept)', table: 'matches',
      where: `league_id IN (SELECT id FROM leagues WHERE ext_id IS NOT NULL AND ext_id NOT IN (${published}))
              AND NOT (status = 'ended' AND tip_outcome <> 'pending')
              AND NOT EXISTS (SELECT 1 FROM post_matches pm WHERE pm.match_id = matches.id)`, params: [] },
    { name: 'old finished matches', table: 'matches',
      where: `status = 'ended' AND kickoff_at < ? AND NOT EXISTS (SELECT 1 FROM post_matches pm WHERE pm.match_id = matches.id)`,
      params: [before(RETENTION.matchDays)] },
    { name: 'old or future-dated training results', table: 'training_results',
      where: 'played_at < ? OR played_at > ?', params: [before(RETENTION.trainingResultDays), iso()] },
    { name: 'stale form / head-to-head markers', table: 'insights_sync', where: 'synced_at < ?', params: [before(RETENTION.insightsDays)] },
    { name: 'past results nobody points at', table: 'past_results',
      where: `NOT EXISTS (SELECT 1 FROM insights_sync s WHERE s.synced_at >= ? AND s.key IN (
                'team:' || past_results.home_ext, 'team:' || past_results.away_ext,
                'h2h:' || min(past_results.home_ext, past_results.away_ext) || '-' || max(past_results.home_ext, past_results.away_ext)))`,
      params: [before(RETENTION.insightsDays)] },
    { name: 'expired refresh tokens', table: 'refresh_tokens', where: 'expires_at < ?1 OR revoked_at < ?1', params: [before(RETENTION.authDays)] },
    { name: 'old notifications', table: 'notifications', where: 'created_at < ?', params: [before(RETENTION.notificationDays)] },
    { name: 'old viewing history', table: 'recently_viewed', where: 'viewed_at < ?', params: [before(RETENTION.recentlyViewedDays)] },
    { name: 'old AI request records', table: 'ai_usage', where: 'created_at < ?', params: [before(RETENTION.aiUsageDays)] },
    { name: 'expired sign-in codes', table: 'otp_codes', where: 'expires_at < ?', params: [before(RETENTION.authDays)] },
  ];
}

export interface PruneReport { total: number; rules: { name: string; table: string; rows: number }[]; dryRun: boolean }

/** Deletes data past its retention window, in one transaction. With `dryRun` it only counts what would go. */
export async function pruneOldData(dryRun = false): Promise<PruneReport> {
  const all = rules();
  let counts: number[];
  if (dryRun) {
    counts = [];
    for (const r of all) counts.push((await queryOne<{ n: number }>(`SELECT count(*) AS n FROM ${r.table} WHERE ${r.where}`, r.params))!.n);
  } else {
    // RETURNING 1 counts the rows each rule removed itself, not the ones that went with them through cascades.
    const results = await batch(all.map((r): Statement => [`DELETE FROM ${r.table} WHERE ${r.where} RETURNING 1 AS n`, r.params]));
    counts = results.map((r) => r.rows.length);
  }
  const report = all.map((r, i) => ({ name: r.name, table: r.table, rows: counts[i] }));
  return { total: report.reduce((s, r) => s + r.rows, 0), rules: report, dryRun };
}

export async function databaseBytes(): Promise<number> {
  return (await env().DB.prepare('SELECT 1').all()).meta.size_after ?? 0;
}
