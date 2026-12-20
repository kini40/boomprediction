import { ago, ahead, DAY, HOUR, iso, list, query, queryOne } from '../db';
import { MARKET_LABELS, type Market } from '../lib/markets';
import { compareToMarket } from '../lib/odds';

export interface TeamDTO {
  id: number;
  name: string;
  shortName: string | null;
  logoUrl: string | null;
  colors: { primary: string; secondary: string };
}
/** What the bookmakers offer on a market, next to the model's own confidence. */
export interface OddsDTO {
  /** Best decimal price on offer and who offers it. */
  price: number;
  bookmaker: string;
  /** Bookmakers' consensus probability in percent, margin removed. */
  implied: number;
  /** How many bookmakers priced it. */
  books: number;
  /** Model confidence minus the bookmakers' probability, in percentage points (positive = the model likes it more). */
  edge: number;
  /** Expected profit per 100 staked at the best price if the model is right, in percent. */
  value: number;
  updatedAt: string;
}
export interface MarketDTO {
  market: Market;
  label: string;
  confidence: number;
  selected: boolean;
  odds: OddsDTO | null;
}
export interface MatchDTO {
  id: string;
  sport: string;
  league: { id: number; slug: string; name: string; country: string | null; logoUrl: string | null; flagUrl: string | null };
  kickoffAt: string;
  /** Stadium and city as the data provider reports them; null until the fixture has been synced since venues were stored. */
  venue: { name: string | null; city: string | null } | null;
  /** When the page's content last changed: the latest prediction, or the final whistle for a finished match. Not the sync time. */
  changedAt: string;
  status: 'upcoming' | 'live' | 'ended';
  clock: string | null;
  homeScore: number | null;
  awayScore: number | null;
  home: TeamDTO;
  away: TeamDTO;
  /** pending = not reviewed yet; picked = tip published; no_pick = reviewed, nothing confident enough; insufficient = not enough form data */
  analysis: 'pending' | 'picked' | 'no_pick' | 'insufficient';
  /** true = predicted after kickoff from data before that day (a backtest, not a live call); excluded from the track record */
  retro: boolean;
  tip: { market: Market; label: string; confidence: number; outcome: 'pending' | 'won' | 'lost'; odds: OddsDTO | null } | null;
  markets: MarketDTO[];
  events: { side: 'home' | 'away'; minute: string; kind: string; player: string }[];
}

export interface MatchFilter {
  sport?: string;
  status?: string;
  leagueSlug?: string;
  /** matches where this team (our teams.id) plays, home or away */
  teamId?: number;
  q?: string;
  settled?: boolean;
  hasTip?: boolean;
  /** only matches whose published tip has at least this calibrated confidence */
  minConfidence?: number;
  from?: string;
  to?: string;
  ids?: string[];
  limit?: number;
  offset?: number;
  order?: 'feed' | 'recent' | 'league' | 'picks';
}

const BASE = `
  FROM matches m
  JOIN leagues l ON l.id = m.league_id
  JOIN teams h ON h.id = m.home_team_id
  JOIN teams a ON a.id = m.away_team_id`;

const COLUMNS = `
  m.id, m.sport, m.kickoff_at, m.venue_name, m.venue_city, m.created_at, m.updated_at, m.status, m.clock, m.home_score, m.away_score, m.tip_outcome, m.analysis_status, m.predicted_at,
  l.id AS league_id, l.slug AS league_slug, l.name AS league_name, l.country AS league_country,
  l.logo_url AS league_logo, l.flag_url AS league_flag,
  h.id AS home_id, h.name AS home_name, h.short_name AS home_short, h.logo_url AS home_logo, h.color_primary AS home_c1, h.color_secondary AS home_c2,
  a.id AS away_id, a.name AS away_name, a.short_name AS away_short, a.logo_url AS away_logo, a.color_primary AS away_c1, a.color_secondary AS away_c2`;

/** `updated_at` moves on every sync, so it is only trusted for live games; otherwise the prediction or the result decides. */
const changedAt = (r: any): string => {
  const latest = (...d: (string | null | undefined)[]) => d.filter((x): x is string => !!x).sort().pop()!;
  if (r.status === 'live') return r.updated_at;
  return r.status === 'ended' ? latest(r.kickoff_at, r.predicted_at) : latest(r.predicted_at, r.created_at);
};

async function hydrate(rows: any[]): Promise<MatchDTO[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [preds, events, odds] = await Promise.all([
    query(
      `SELECT match_id, market, confidence, is_selected FROM match_predictions
       WHERE match_id IN (SELECT value FROM json_each(?)) ORDER BY confidence DESC, market`,
      [list(ids)],
    ),
    query(
      `SELECT match_id, side, minute, kind, player FROM match_events
       WHERE match_id IN (SELECT value FROM json_each(?)) ORDER BY sort, id`,
      [list(ids)],
    ),
    query(
      `SELECT match_id, market, odds, bookmaker, implied, books, updated_at
         FROM match_odds WHERE match_id IN (SELECT value FROM json_each(?))`,
      [list(ids)],
    ),
  ]);
  const oddsBy = new Map<string, any>();
  for (const o of odds) oddsBy.set(`${o.match_id}:${o.market}`, o);
  const predBy = new Map<string, any[]>();
  for (const p of preds) (predBy.get(p.match_id) ?? predBy.set(p.match_id, []).get(p.match_id)!).push(p);
  const evBy = new Map<string, any[]>();
  for (const e of events) (evBy.get(e.match_id) ?? evBy.set(e.match_id, []).get(e.match_id)!).push(e);

  return rows.map((r) => {
    const markets: MarketDTO[] = (predBy.get(r.id) ?? []).map((p) => {
      const o = oddsBy.get(`${r.id}:${p.market}`);
      return {
        market: p.market,
        label: MARKET_LABELS[p.market as Market],
        confidence: p.confidence,
        selected: !!p.is_selected,
        odds: o
          ? {
              price: o.odds, bookmaker: o.bookmaker, implied: o.implied, books: o.books,
              ...compareToMarket(p.confidence, { best: o.odds, implied: o.implied }),
              updatedAt: o.updated_at,
            }
          : null,
      };
    });
    const sel = markets.find((m) => m.selected);
    return {
      id: r.id,
      sport: r.sport,
      league: {
        id: r.league_id, slug: r.league_slug, name: r.league_name, country: r.league_country,
        logoUrl: r.league_logo, flagUrl: r.league_flag,
      },
      kickoffAt: r.kickoff_at,
      venue: r.venue_name || r.venue_city ? { name: r.venue_name, city: r.venue_city } : null,
      changedAt: changedAt(r),
      status: r.status,
      clock: r.clock,
      homeScore: r.home_score,
      awayScore: r.away_score,
      home: {
        id: r.home_id,
        name: r.home_name,
        shortName: r.home_short,
        logoUrl: r.home_logo,
        colors: { primary: r.home_c1, secondary: r.home_c2 },
      },
      away: {
        id: r.away_id,
        name: r.away_name,
        shortName: r.away_short,
        logoUrl: r.away_logo,
        colors: { primary: r.away_c1, secondary: r.away_c2 },
      },
      retro: !!r.predicted_at && r.predicted_at > r.kickoff_at,
      analysis: sel ? 'picked' : (r.analysis_status ?? 'pending'),
      tip: sel
        ? { market: sel.market, label: sel.label, confidence: sel.confidence, outcome: r.tip_outcome, odds: sel.odds }
        : null,
      markets,
      events: (evBy.get(r.id) ?? []).map((e) => ({
        side: e.side,
        minute: e.minute,
        kind: e.kind,
        player: e.player,
      })),
    };
  });
}

function buildWhere(f: MatchFilter) {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, ...values: unknown[]) => {
    params.push(...values);
    where.push(sql);
  };
  const inList = (column: string) => `${column} IN (SELECT value FROM json_each(?))`;
  if (f.sport) add('m.sport = ?', f.sport);
  if (f.status) add(inList('m.status'), list(f.status.split(',')));
  if (f.leagueSlug) add('l.slug = ?', f.leagueSlug);
  if (f.teamId) add('(h.id = ? OR a.id = ?)', f.teamId, f.teamId);
  if (f.ids) add(inList('m.id'), list(f.ids));
  if (f.from) add('m.kickoff_at >= ?', iso(f.from));
  if (f.to) add('m.kickoff_at < ?', iso(f.to));
  if (f.hasTip) add('EXISTS (SELECT 1 FROM match_predictions tp WHERE tp.match_id = m.id AND tp.is_selected = 1)');
  if (f.minConfidence) {
    add('EXISTS (SELECT 1 FROM match_predictions tp WHERE tp.match_id = m.id AND tp.is_selected = 1 AND tp.confidence >= ?)', f.minConfidence);
  }
  if (f.settled) add(`m.status = 'ended' AND m.tip_outcome <> 'pending'`);
  if (f.q) {
    const term = f.q.trim();
    add('(instr(lower(h.name), lower(?)) > 0 OR instr(lower(a.name), lower(?)) > 0 OR instr(lower(l.name), lower(?)) > 0)', term, term, term);
  }
  return { whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export async function listMatches(f: MatchFilter): Promise<{ items: MatchDTO[]; total: number }> {
  const built = buildWhere(f);
  // A postponed game is no pick for the day: leave it out when ranking by strength.
  const whereSql = f.order === 'picks' ? `${built.whereSql || 'WHERE true'} AND COALESCE(m.clock, '') <> 'Postponed'` : built.whereSql;
  const params = built.params;
  const order =
    f.order === 'recent'
      ? 'ORDER BY m.kickoff_at DESC'
      : f.order === 'league'
      ? 'ORDER BY l.sort_order, l.name, m.kickoff_at, m.id'
      : f.order === 'picks'
      // strongest edge first: how far the tip beats its market's usual frequency, then raw confidence
      ? `ORDER BY m.pick_score DESC NULLS LAST,
           (SELECT max(tp.confidence) FROM match_predictions tp WHERE tp.match_id = m.id AND tp.is_selected = 1) DESC NULLS LAST,
           m.kickoff_at, m.id`
      : `ORDER BY CASE m.status WHEN 'live' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END,
         CASE WHEN m.status = 'ended' THEN -unixepoch(m.kickoff_at) ELSE unixepoch(m.kickoff_at) END`;

  const totalRow = await queryOne<{ n: number }>(`SELECT count(*) AS n ${BASE} ${whereSql}`, params);
  const limit = Math.min(Math.max(f.limit ?? 30, 1), 500);
  const offset = Math.max(f.offset ?? 0, 0);
  const rows = await query(
    `SELECT ${COLUMNS} ${BASE} ${whereSql} ${order} LIMIT ${limit} OFFSET ${offset}`,
    params,
  );
  return { items: await hydrate(rows), total: totalRow?.n ?? 0 };
}

export interface LeagueGroup {
  id: number; slug: string; name: string; country: string | null; logoUrl: string | null; flagUrl: string | null;
  matches: number; live: number;
}

/** One row per competition that has matches under the filter (used for the home page dropdowns). */
export async function listLeagueGroups(f: MatchFilter): Promise<LeagueGroup[]> {
  const { whereSql, params } = buildWhere(f);
  const rows = await query(
    `SELECT l.id, l.slug, l.name, l.country, l.logo_url, l.flag_url,
            count(*) AS matches, count(*) FILTER (WHERE m.status = 'live') AS live
       ${BASE} ${whereSql}
      GROUP BY l.id ORDER BY l.sort_order, l.name`, params);
  return rows.map((r) => ({
    id: r.id, slug: r.slug, name: r.name, country: r.country, logoUrl: r.logo_url, flagUrl: r.flag_url,
    matches: r.matches, live: r.live,
  }));
}

/** Hit rate of the published record: tips made before kickoff and settled, last 30 days, plus lifetime and pending counts. */
export async function accuracySnapshot() {
  const row = await queryOne<{ won30: number; settled30: number; settled_all: number; pending: number }>(`
    SELECT
      count(*) FILTER (WHERE status = 'ended' AND tip_outcome = 'won' AND kickoff_at > ?1) AS won30,
      count(*) FILTER (WHERE status = 'ended' AND tip_outcome <> 'pending' AND kickoff_at > ?1) AS settled30,
      count(*) FILTER (WHERE status = 'ended' AND tip_outcome <> 'pending') AS settled_all,
      count(*) FILTER (WHERE status IN ('live','upcoming') AND kickoff_at BETWEEN ?2 AND ?3) AS pending
    FROM matches m
    WHERE EXISTS (SELECT 1 FROM match_predictions p WHERE p.match_id = m.id AND p.is_selected = 1)
      -- backtested predictions (made after kickoff) never count toward the published record
      AND (m.predicted_at IS NULL OR m.predicted_at <= m.kickoff_at)`,
    [ago(30 * DAY), ago(12 * HOUR), ahead(24 * HOUR)]);
  const settled30 = row?.settled30 ?? 0;
  return {
    accuracy30d: settled30 ? Math.round((row!.won30 / settled30) * 1000) / 10 : null,
    picks30d: settled30,
    verifiedPicks: row?.settled_all ?? 0,
    pendingPicks: row?.pending ?? 0,
  };
}

export async function getMatch(id: string): Promise<MatchDTO | null> {
  const rows = await query(`SELECT ${COLUMNS} ${BASE} WHERE m.id = ?`, [id]);
  const match = (await hydrate(rows))[0] ?? null;
  if (match && !match.venue) {
    // Not stored for this fixture yet: the club's own ground, from its latest home match that has one.
    const home = await queryOne<{ venue_name: string | null; venue_city: string | null }>(
      `SELECT venue_name, venue_city FROM matches WHERE home_team_id = ? AND (venue_name IS NOT NULL OR venue_city IS NOT NULL)
        ORDER BY kickoff_at DESC LIMIT 1`, [match.home.id]);
    if (home) match.venue = { name: home.venue_name, city: home.venue_city };
  }
  return match;
}

export async function getMatchDetail(id: string) {
  const match = await getMatch(id);
  if (!match) return null;
  const [lineups, stats] = await Promise.all([
    query(`SELECT side, formation, players FROM match_lineups WHERE match_id = ?`, [id]),
    query(
      `SELECT label, home_value, away_value, is_percent FROM match_stats WHERE match_id = ? ORDER BY sort`,
      [id],
    ),
  ]);
  return {
    ...match,
    lineups: lineups.map((l) => ({ side: l.side, formation: l.formation, players: JSON.parse(l.players) })),
    stats: stats.map((s) => ({
      label: s.label,
      home: s.home_value,
      away: s.away_value,
      isPercent: !!s.is_percent,
    })),
  };
}
