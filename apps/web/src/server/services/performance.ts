/**
 * How published tips have actually done. Only tips made before kickoff and settled count, the same rule as the headline
 * accuracy figure.
 */
import { ago, DAY, query, queryOne } from '../db';
import { MARKET_LABELS, type Market } from '../lib/markets';

const SETTLED = `
  FROM matches m
  JOIN match_predictions p ON p.match_id = m.id AND p.is_selected = 1
  JOIN leagues l ON l.id = m.league_id
 WHERE m.status = 'ended' AND m.tip_outcome <> 'pending' AND m.kickoff_at > ?1
   AND (m.predicted_at IS NULL OR m.predicted_at <= m.kickoff_at)`;
const COUNTS = `count(*) AS n, count(*) FILTER (WHERE m.tip_outcome = 'won') AS won`;

export async function performance(days: number, detailed: boolean) {
  const since = [ago(days * DAY)];
  const total = (await queryOne<{ n: number; won: number; stated: number | null }>(`SELECT ${COUNTS}, avg(p.confidence) AS stated ${SETTLED}`, since))!;
  const summary = { days, settled: total.n, won: total.won, statedAverage: total.stated == null ? null : Math.round(total.stated * 10) / 10 };
  if (!detailed) return { summary, detail: null };

  const [markets, leagues, bands, weeks] = await Promise.all([
    query<{ market: string; n: number; won: number }>(`SELECT p.market, ${COUNTS} ${SETTLED} GROUP BY p.market ORDER BY n DESC`, since),
    query<{ name: string; country: string | null; n: number; won: number }>(
      `SELECT l.name, l.country, ${COUNTS} ${SETTLED} GROUP BY l.id ORDER BY n DESC, l.name LIMIT 15`, since),
    query<{ band: number; n: number; won: number; stated: number }>(
      `SELECT min(p.confidence / 10 * 10, 90) AS band, ${COUNTS}, avg(p.confidence) AS stated ${SETTLED} GROUP BY band ORDER BY band`, since),
    // Weeks start on Monday.
    query<{ week: string; n: number; won: number }>(
      `SELECT date(m.kickoff_at, 'weekday 0', '-6 days') AS week, ${COUNTS} ${SETTLED} GROUP BY week ORDER BY week`, since),
  ]);
  return {
    summary,
    detail: {
      markets: markets.map((r) => ({ label: MARKET_LABELS[r.market as Market], n: r.n, won: r.won })),
      leagues: leagues.map((r) => ({ label: r.country && r.country !== 'World' ? `${r.name} (${r.country})` : r.name, n: r.n, won: r.won })),
      bands: bands.map((r) => ({ label: r.band >= 90 ? '90% and up' : `${r.band}-${r.band + 9}%`, n: r.n, won: r.won, stated: Math.round(r.stated) })),
      weeks,
    },
  };
}

/**
 * The public part of the track record: win rate by market and by competition over the last 90 days, same rule as above.
 * Weekly, confidence-band and longer-window analytics stay with Pro.
 */
export async function publicBreakdown() {
  const full = await performance(90, true);
  return { days: 90, settled: full.summary.settled, won: full.summary.won, markets: full.detail!.markets, leagues: full.detail!.leagues };
}
