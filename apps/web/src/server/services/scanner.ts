/** Upcoming football fixtures filtered by the model's figures and each team's recent games. Stored data only. */
import { cleanFilters, FILTER_SHAPE, type ScanFilters } from '../../lib/scanner';
import { ahead, DAY, iso, list, query } from '../db';
import { MARKET_LABELS, type Market } from '../lib/markets';
import { compareToMarket } from '../lib/odds';
import { readQuestion } from '../lib/scanQuestion';
import { complete, type TokensUsed } from './llm';

export interface TeamStats {
  played: number; wins5: number; gfAvg: number; gaAvg: number; over25Pct: number; bttsPct: number;
  /** Win share of its recent games at this fixture's venue (home for the home side), or null with none. */
  venueWinPct: number | null;
}
export type Quality = 'high' | 'medium' | 'low';
export interface ScanRow {
  matchId: string;
  kickoffAt: string;
  league: { slug: string; name: string; country: string | null };
  home: string;
  away: string;
  market: Market;
  label: string;
  probability: number;
  isTip: boolean;
  xg: { home: number; away: number } | null;
  odds: { price: number; bookmaker: string; implied: number; edge: number; updatedAt: string } | null;
  form: { home: TeamStats | null; away: TeamStats | null };
  quality: Quality;
  predictedAt: string | null;
}

/** Each team's last 10 games. Teams whose history was never downloaded are left out rather than shown part-way. */
async function teamStats(exts: number[]) {
  const rows = await query<any>(
    `WITH wanted AS (
       SELECT t.value AS ext FROM json_each(?1) t JOIN insights_sync s ON s.key = 'team:' || t.value),
     games AS (
       SELECT w.ext, r.played_at, r.hg AS gf, r.ag AS ga, 1 AS at_home FROM wanted w JOIN past_results r ON r.home_ext = w.ext
       UNION ALL
       SELECT w.ext, r.played_at, r.ag AS gf, r.hg AS ga, 0 AS at_home FROM wanted w JOIN past_results r ON r.away_ext = w.ext),
     recent AS (SELECT *, row_number() OVER (PARTITION BY ext ORDER BY played_at DESC) AS n FROM games WHERE played_at < ?2)
     SELECT ext, count(*) AS played, count(*) FILTER (WHERE n <= 5 AND gf > ga) AS wins5,
            avg(gf) AS gf, avg(ga) AS ga, sum(gf + ga > 2) AS over25, sum(gf > 0 AND ga > 0) AS btts,
            sum(at_home) AS home_played, sum(at_home AND gf > ga) AS home_wins,
            sum(NOT at_home) AS away_played, sum((NOT at_home) AND gf > ga) AS away_wins
       FROM recent WHERE n <= 10 GROUP BY ext`, [list(exts), iso()]);
  return new Map<number, any>(rows.map((r) => [r.ext, r]));
}

const round1 = (x: number) => Math.round(x * 10) / 10;
function side(r: any, venue: 'home' | 'away'): TeamStats | null {
  if (!r) return null;
  const at = r[`${venue}_played`], won = r[`${venue}_wins`];
  return {
    played: r.played, wins5: r.wins5, gfAvg: round1(r.gf), gaAvg: round1(r.ga),
    over25Pct: Math.round((r.over25 / r.played) * 100), bttsPct: Math.round((r.btts / r.played) * 100),
    venueWinPct: at ? Math.round((won / at) * 100) : null,
  };
}

/** How much the figures for a fixture rest on: rated games behind the model, and recent results for both teams. */
export function dataQuality(inputs: any, home: TeamStats | null, away: TeamStats | null): Quality {
  const rated = inputs?.source === 'ratings' ? Math.min(inputs.home.games, inputs.away.games) : 0;
  const form = !!home && !!away && Math.min(home.played, away.played) >= 5;
  if (rated >= 20 && form) return 'high';
  return rated >= 10 || form ? 'medium' : 'low';
}

/** The kickoff window `when` means for someone whose clock is `tz` minutes behind UTC (Date#getTimezoneOffset). */
export function window(when: ScanFilters['when'], tz = 0, now = Date.now()): [string, string] {
  const midnight = Math.floor((now - tz * 60_000) / DAY) * DAY + tz * 60_000;
  if (when === 'today') return [iso(now), iso(midnight + DAY)];
  if (when === 'tomorrow') return [iso(midnight + DAY), iso(midnight + 2 * DAY)];
  return [iso(now), iso(now + (when === 'week' ? 7 : 8) * DAY)];
}

const MAX_ROWS = 100;

export async function scan(f: ScanFilters, opts: { tz?: number; ids?: string[] } = {}) {
  const [from, to] = window(f.when, opts.tz);
  const where = [`m.sport = 'football'`, `m.status = 'upcoming'`, 'm.kickoff_at >= ?', 'm.kickoff_at < ?'];
  const params: unknown[] = [from, to];
  if (f.market) { where.push('p.market = ?'); params.push(f.market); } else where.push('p.is_selected = 1');
  if (f.league) { where.push('l.slug = ?'); params.push(f.league); }
  if (f.minProb !== undefined) { where.push('p.confidence >= ?'); params.push(f.minProb); }
  if (f.maxProb !== undefined) { where.push('p.confidence <= ?'); params.push(f.maxProb); }
  if (opts.ids) { where.push('m.id IN (SELECT value FROM json_each(?))'); params.push(list(opts.ids)); }

  const found = await query<any>(
    `SELECT m.id, m.kickoff_at, m.home_xg, m.away_xg, m.model_inputs, m.predicted_at,
            l.slug, l.name AS league, l.country, h.name AS home, h.ext_id AS home_ext, a.name AS away, a.ext_id AS away_ext,
            p.market, p.confidence, p.is_selected, o.odds, o.bookmaker, o.implied, o.updated_at AS odds_at
       FROM matches m JOIN match_predictions p ON p.match_id = m.id
       JOIN leagues l ON l.id = m.league_id JOIN teams h ON h.id = m.home_team_id JOIN teams a ON a.id = m.away_team_id
       LEFT JOIN match_odds o ON o.match_id = m.id AND o.market = p.market
      WHERE ${where.join(' AND ')} ORDER BY p.confidence DESC, m.kickoff_at LIMIT 1500`, params);
  const stats = await teamStats([...new Set(found.flatMap((r) => [r.home_ext, r.away_ext]).filter(Boolean))]);

  /** Rows that could not be judged because a filter needs a figure they do not have. */
  let noData = 0;
  const rows: ScanRow[] = [];
  for (const r of found) {
    const home = side(stats.get(r.home_ext), 'home'), away = side(stats.get(r.away_ext), 'away');
    const xg = r.home_xg != null && r.away_xg != null ? { home: r.home_xg as number, away: r.away_xg as number } : null;
    const quality = dataQuality(r.model_inputs ? JSON.parse(r.model_inputs) : null, home, away);

    const needsForm = [f.minHomeWins, f.minAwayWins, f.minBtts, f.minOver25, f.maxOver25, f.minScored].some((v) => v !== undefined);
    if ((needsForm && (!home || !away))
      || ((f.minXg !== undefined || f.maxXg !== undefined) && !xg)
      || ((f.minOdds !== undefined || f.maxOdds !== undefined) && r.odds == null)
      || (f.minHomeVenue !== undefined && home?.venueWinPct == null)
      || (f.minAwayVenue !== undefined && away?.venueWinPct == null)) { noData++; continue; }

    const both = (pick: (s: TeamStats) => number) => (pick(home!) + pick(away!)) / 2;
    const total = xg ? xg.home + xg.away : 0;
    if ((f.minXg !== undefined && total < f.minXg) || (f.maxXg !== undefined && total > f.maxXg)
      || (f.minOdds !== undefined && r.odds < f.minOdds) || (f.maxOdds !== undefined && r.odds > f.maxOdds)
      || (f.minHomeWins !== undefined && home!.wins5 < f.minHomeWins) || (f.minAwayWins !== undefined && away!.wins5 < f.minAwayWins)
      || (f.minHomeVenue !== undefined && home!.venueWinPct! < f.minHomeVenue)
      || (f.minAwayVenue !== undefined && away!.venueWinPct! < f.minAwayVenue)
      || (f.minBtts !== undefined && both((s) => s.bttsPct) < f.minBtts)
      || (f.minOver25 !== undefined && both((s) => s.over25Pct) < f.minOver25)
      || (f.maxOver25 !== undefined && both((s) => s.over25Pct) > f.maxOver25)
      || (f.minScored !== undefined && Math.min(home!.gfAvg, away!.gfAvg) < f.minScored)
      || (f.quality === 'high' && quality !== 'high') || (f.quality === 'medium' && quality === 'low')) continue;

    rows.push({
      matchId: r.id, kickoffAt: r.kickoff_at, league: { slug: r.slug, name: r.league, country: r.country },
      home: r.home, away: r.away, market: r.market, label: MARKET_LABELS[r.market as Market], probability: r.confidence, isTip: !!r.is_selected,
      xg, form: { home, away }, quality, predictedAt: r.predicted_at,
      odds: r.odds != null
        ? { price: r.odds, bookmaker: r.bookmaker, implied: r.implied, edge: compareToMarket(r.confidence, { best: r.odds, implied: r.implied }).edge, updatedAt: r.odds_at }
        : null,
    });
  }

  const totalXg = (x: ScanRow) => (x.xg ? x.xg.home + x.xg.away : -1);
  if (f.sort === 'kickoff') rows.sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt) || b.probability - a.probability);
  else if (f.sort === 'xg') rows.sort((a, b) => totalXg(b) - totalXg(a));
  else if (f.sort === 'edge') rows.sort((a, b) => (b.odds?.edge ?? -999) - (a.odds?.edge ?? -999));
  return { items: rows.slice(0, MAX_ROWS), total: rows.length, noData, generatedAt: iso() };
}

/** Competitions that have fixtures the scanner can look at. */
export const scanLeagues = () => query<{ slug: string; name: string; country: string | null }>(
  `SELECT DISTINCT l.slug, l.name, l.country FROM leagues l JOIN matches m ON m.league_id = l.id
    WHERE m.sport = 'football' AND m.status = 'upcoming' AND m.kickoff_at BETWEEN ? AND ? ORDER BY l.name`, [iso(), ahead(8 * DAY)]);

const QUESTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    when: { type: 'string', enum: ['today', 'tomorrow', 'week'] },
    league: { type: 'string' },
    market: { type: 'string', enum: [...FILTER_SHAPE.market.options] },
    minProb: { type: 'integer' }, maxProb: { type: 'integer' },
    minOdds: { type: 'number' }, maxOdds: { type: 'number' },
    minXg: { type: 'number' }, maxXg: { type: 'number' },
    minHomeWins: { type: 'integer' }, minAwayWins: { type: 'integer' },
    minHomeVenue: { type: 'integer' }, minAwayVenue: { type: 'integer' },
    minBtts: { type: 'integer' }, minOver25: { type: 'integer' }, maxOver25: { type: 'integer' },
    minScored: { type: 'number' },
    quality: { type: 'string', enum: ['medium', 'high'] },
    sort: { type: 'string', enum: ['probability', 'kickoff', 'xg', 'edge'] },
    unsupported: { type: 'string' },
  },
};

const QUESTION_SYSTEM = `Turn a request to find football fixtures into scanner filters. Only fill in what the request asks for; leave everything else out.
Probabilities and shares are whole percentages. "Expected goals" is both teams together. Wins are out of each team's last five games. league is one of the slugs listed.
If part of the request cannot be expressed with these filters (players, injuries, corners, cards, another sport...), say which in "unsupported".`;

/** A sentence to filters. Claude only chooses filter values; the results always come from the database. */
export async function filtersFromQuestion(question: string) {
  const leagues = await scanLeagues();
  const out = await complete({
    system: QUESTION_SYSTEM, schema: QUESTION_SCHEMA,
    prompt: `Leagues:\n${leagues.map((l) => `${l.slug} = ${l.name}${l.country ? ` (${l.country})` : ''}`).join('\n')}\n\nRequest: ${question}`,
  });
  const used: TokensUsed | undefined = out?.used;
  try {
    if (out) {
      const data = JSON.parse(out.text);
      const filters = cleanFilters(data);
      if (filters.league && !leagues.some((l) => l.slug === filters.league)) delete filters.league;
      return { filters, unsupported: typeof data.unsupported === 'string' ? data.unsupported.slice(0, 200) : null, source: 'claude' as const, used };
    }
  } catch { /* not the JSON asked for: fall back to reading the words */ }
  return { filters: readQuestion(question, leagues), unsupported: null, source: 'rules' as const, used };
}
