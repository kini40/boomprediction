import { ago, ahead, batch, chunks, col, DAY, HOUR, iso, list, query, queryOne, run, type Statement } from '../db';
import { config } from '../env';
import { chooseTip, xgFromProviderStats } from '../lib/analysis';
import { calibrate, CORNER_BOUNDS, getCalibration, publishable, RatingBook, syncTraining, trainCalibration, trainCalibrationIfStale } from './modelTraining';
import { backfillTrainingCorners, backfillTrainingHalfCorners, cornersOf, settleCorners, settleHalfCorners } from './corners';
import { fb, footballApiEnabled, requestsRemaining } from '../lib/footballApi';
import { hasEnoughHistory, isPublishedLeague, PUBLISHED_LEAGUE_IDS } from '../lib/publishedLeagues';
import { evaluateRow, type MatchFacts, type Market } from '../lib/markets';
import { cornerConfidence, footballMarketConfidence, halfCornerConfidence } from '../lib/predictor';
import { expectedGoals } from '../lib/ratings';
import { dailyRunDue } from '../lib/schedule';
import { prefetchInsights } from './insights';
import { acquireLock, getState, releaseLock, setState } from './jobs';
import { databaseBytes, pruneOldData } from './maintenance';
import { accuracySnapshot } from './matches';
import { syncOdds } from './odds';
import type { ModelInputs } from '../lib/matchAnalysis';

/**
 * Competitions we keep full tables / top scorers / 7-day fixture windows for. Every other competition the
 * provider lists (cups, national teams, lower divisions...) is discovered from the daily fixture sweep.
 */
export const COMPETITIONS = [
  { ext: 39, slug: 'epl', name: 'Premier League', country: 'England', top5: true },
  { ext: 140, slug: 'laliga', name: 'LaLiga', country: 'Spain', top5: true },
  { ext: 135, slug: 'seriea', name: 'Serie A', country: 'Italy', top5: true },
  { ext: 78, slug: 'bundesliga', name: 'Bundesliga', country: 'Germany', top5: true },
  { ext: 61, slug: 'ligue1', name: 'Ligue 1', country: 'France', top5: true },
  { ext: 2, slug: 'ucl', name: 'UEFA Champions League', country: null, top5: false },
  { ext: 3, slug: 'uel', name: 'UEFA Europa League', country: null, top5: false },
  { ext: 848, slug: 'uecl', name: 'UEFA Europa Conference League', country: null, top5: false },
] as const;
type Comp = (typeof COMPETITIONS)[number];
const CURATED_IDS: number[] = COMPETITIONS.map((c) => c.ext);

/** Well-known competitions listed ahead of the long tail (provider league ids, in display order). */
const PRIORITY = [3, 848, 1, 4, 5, 6, 9, 960, 32, 29, 30, 31, 34, 10, 13, 11, 45, 48, 40, 41, 143, 137, 81, 66, 141, 136, 79,
  62, 88, 94, 144, 203, 179, 253, 262, 71, 128, 307, 98];

/** European season id = the year it starts in (Aug-May). */
export const seasonFor = (d = new Date()) => (d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1);

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export interface SyncSummary {
  leagues: number;
  standings: number;
  scorers: number;
  fixtures: number;
  analysed: number;
  picked: number;
  trainedLeagues: number;
  trainingResults: number;
  settled: number;
  odds: number;
  insights: number;
  lineups: number;
  detailMatches: number;
  errors: string[];
  requestsRemaining: number | null;
}
export const emptySummary = (): SyncSummary => ({
  leagues: 0, standings: 0, scorers: 0, fixtures: 0, analysed: 0, picked: 0, trainedLeagues: 0, trainingResults: 0, settled: 0, odds: 0, insights: 0, lineups: 0, detailMatches: 0, errors: [],
  requestsRemaining: null,
});

// ---------------------------------------------------------------- helpers

/** Deterministic fallback crest colours so a club always looks the same when it has no logo. */
function colorsFor(name: string): [string, string] {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hsl = (hue: number, s: number, l: number) => {
    const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
    const f = (n: number) => {
      const k = (n + hue / 30) % 12;
      const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(255 * c).toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  };
  return [hsl(h % 360, 62, 38), hsl((h + 40) % 360, 30, 88)];
}

const slugify = (s: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

const https = (u: unknown) => (typeof u === 'string' && u.startsWith('https://') ? u : null);
const playerPhoto = (id: unknown) => (id ? `https://media.api-sports.io/football/players/${id}.png` : null);

type Statuses = 'upcoming' | 'live' | 'ended';
const LIVE = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'SUSP', 'INT', 'LIVE']);
const ENDED = new Set(['FT', 'AET', 'PEN']);

function mapStatus(short: string): Statuses | 'drop' | 'skip' {
  if (short === 'CANC' || short === 'ABD') return 'drop';
  if (LIVE.has(short)) return 'live';
  if (ENDED.has(short)) return 'ended';
  if (short === 'AWD' || short === 'WO') return 'skip';
  return 'upcoming'; // TBD, NS, PST
}

function clockFor(short: string, elapsed: number | null, extra: number | null): string | null {
  if (short === 'HT') return 'Half-time';
  if (short === 'FT') return 'FT · 90:00';
  if (short === 'AET') return 'AET · 120:00';
  if (short === 'PEN') return 'FT · Pens';
  if (short === 'PST') return 'Postponed';
  if (LIVE.has(short) && elapsed != null) return `Live · ${elapsed}${extra ? '+' + extra : ''}:00`;
  return null;
}

// ---------------------------------------------------------------- leagues & teams

/** Makes sure the curated competitions exist and carry their provider ids. Returns provider id -> our id. */
export async function ensureLeagues(): Promise<Map<number, number>> {
  // A competition first seen in the fixture sweep already exists under a generated slug: adopt it by provider id.
  const writes = COMPETITIONS.flatMap((c, i): Statement[] => [
    ['UPDATE leagues SET slug = ?, name = ?, is_top5 = ?, sort_order = ? WHERE ext_id = ?', [c.slug, c.name, c.top5, i + 1, c.ext]],
    [`INSERT INTO leagues (slug, name, sport, country, is_top5, sort_order, ext_id)
      SELECT ?1, ?2, 'football', ?3, ?4, ?5, ?6 WHERE NOT EXISTS (SELECT 1 FROM leagues WHERE ext_id = ?6)
      ON CONFLICT (slug) DO UPDATE SET ext_id = excluded.ext_id, sort_order = excluded.sort_order`,
      [c.slug, c.name, c.country, c.top5, i + 1, c.ext]],
  ]);
  writes.push(['SELECT id, ext_id FROM leagues WHERE ext_id IN (SELECT value FROM json_each(?))', [list(CURATED_IDS)]]);
  const results = await batch(writes);
  return new Map(results[results.length - 1].rows.map((r) => [r.ext_id, r.id]));
}

/** One row per provider competition block ({id,name,country,logo,flag,season}). */
function leagueStatement(leagues: any[]): Statement {
  const rows = leagues.map((lg) => {
    const cur = CURATED_IDS.indexOf(lg.id);
    const prio = PRIORITY.indexOf(lg.id);
    const sort = cur >= 0 ? cur + 1 : prio >= 0 ? 10 + prio : 1000;
    return [`${slugify(lg.name) || 'league'}-${lg.id}`, lg.name, lg.country ?? null, sort, lg.id, https(lg.logo), https(lg.flag),
      Number.isInteger(lg.season) ? lg.season : null];
  });
  return [
    `INSERT INTO leagues (slug, name, sport, country, is_top5, sort_order, ext_id, logo_url, flag_url, season)
     SELECT ${col(0)}, ${col(1)}, 'football', ${col(2)}, 0, ${col(3)}, ${col(4)}, ${col(5)}, ${col(6)}, ${col(7)}
       FROM json_each(?) WHERE true
     ON CONFLICT (ext_id) DO UPDATE SET name = excluded.name, country = excluded.country, sort_order = excluded.sort_order,
       season = coalesce(excluded.season, leagues.season),
       logo_url = coalesce(excluded.logo_url, leagues.logo_url), flag_url = coalesce(excluded.flag_url, leagues.flag_url)`,
    [list(rows)]];
}

/** Creates or updates the clubs. Their competitions must already be stored. `forceLeague` moves a club to this one. */
function teamStatements(entries: { team: any; leagueExt: number }[], forceLeague = false): Statement[] {
  const byId = new Map<number, unknown[]>();
  for (const { team: t, leagueExt } of entries) {
    if (!t?.id || !t.name || byId.has(t.id)) continue;
    const [c1, c2] = colorsFor(t.name);
    const short = t.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'TBD';
    byId.set(t.id, [t.id, t.name, short, c1, c2, leagueExt, https(t.logo)]);
  }
  if (!byId.size) return [];
  const rows = list([...byId.values()]);
  return [
    // Adopt a pre-existing (seeded) club of the same name before inserting a new one.
    [`UPDATE teams SET ext_id = j.ext
        FROM (SELECT ${col(0)} AS ext, ${col(1)} AS name FROM json_each(?)) AS j
       WHERE teams.ext_id IS NULL AND teams.sport = 'football' AND lower(teams.name) = lower(j.name)
         AND NOT EXISTS (SELECT 1 FROM teams x WHERE x.ext_id = j.ext)`, [rows]],
    [`INSERT INTO teams (ext_id, name, short_name, sport, color_primary, color_secondary, league_id, logo_url)
      SELECT ${col(0)}, ${col(1)}, ${col(2)}, 'football', ${col(3)}, ${col(4)},
             (SELECT id FROM leagues WHERE ext_id = ${col(5)}), ${col(6)}
        FROM json_each(?1) WHERE true
      ON CONFLICT (ext_id) DO UPDATE SET name = excluded.name, logo_url = coalesce(excluded.logo_url, teams.logo_url),
        league_id = CASE WHEN ?2 THEN excluded.league_id ELSE coalesce(teams.league_id, excluded.league_id) END`,
      [rows, forceLeague]],
  ];
}

// ---------------------------------------------------------------- standings & scorers

export async function syncStandings(comp: Comp, season: number) {
  const res = await fb<any>('/standings', { league: comp.ext, season });
  const rows: any[] = (res[0]?.league?.standings ?? []).flat();
  if (!rows.length) return 0;
  const table = rows.map((r) => [r.team.id, r.all.played, r.all.win, r.all.draw, r.all.lose, r.all.goals.for, r.all.goals.against, r.points]);
  await batch([
    ...teamStatements(rows.map((r) => ({ team: r.team, leagueExt: comp.ext })), comp.top5),
    ['DELETE FROM standings WHERE league_id = (SELECT id FROM leagues WHERE ext_id = ?)', [comp.ext]],
    [`INSERT INTO standings (league_id, team_id, played, won, drawn, lost, goals_for, goals_against, points)
      SELECT l.id, t.id, ${[1, 2, 3, 4, 5, 6, 7].map(col).join(', ')}
        FROM json_each(?1) JOIN teams t ON t.ext_id = ${col(0)} JOIN leagues l ON l.ext_id = ?2
       WHERE true
      ON CONFLICT (league_id, team_id) DO UPDATE SET played = excluded.played, won = excluded.won, drawn = excluded.drawn,
        lost = excluded.lost, goals_for = excluded.goals_for, goals_against = excluded.goals_against, points = excluded.points`,
      [list(table), comp.ext]],
  ]);
  return rows.length;
}

export async function syncScorers(comp: Comp, season: number) {
  const res = await fb<any>('/players/topscorers', { league: comp.ext, season });
  const top = res.slice(0, 10);
  if (!top.length) return 0;
  const rows = top.flatMap((p) => {
    const st = p.statistics?.[0];
    return st?.team ? [{
      team: st.team,
      row: [st.team.id, p.player.name, st.goals?.total ?? 0, st.goals?.assists ?? 0, https(p.player.photo) ?? playerPhoto(p.player.id)],
    }] : [];
  });
  await batch([
    ...teamStatements(rows.map((r) => ({ team: r.team, leagueExt: comp.ext }))),
    ['DELETE FROM scorers WHERE league_id = (SELECT id FROM leagues WHERE ext_id = ?)', [comp.ext]],
    [`INSERT INTO scorers (league_id, player_name, team_id, goals, assists, photo_url)
      SELECT l.id, ${col(1)}, t.id, ${col(2)}, ${col(3)}, ${col(4)}
        FROM json_each(?1) JOIN teams t ON t.ext_id = ${col(0)} JOIN leagues l ON l.ext_id = ?2`,
      [list(rows.map((r) => r.row)), comp.ext]],
  ]);
  return top.length;
}

// ---------------------------------------------------------------- keeping tables current

/** Tables are downloaded at least this often, and this often while a result may still be on its way into them. */
const TABLE_MAX_AGE = 6 * HOUR, TABLE_MATCH_AGE = 30 * 60_000;

/**
 * Should a competition's table and scorers be downloaded again? `ok` is when both were last stored, `kickoff` the latest
 * kickoff among its matches that have started. The provider updates them about hourly, so we keep asking until one
 * download was made four hours after that kickoff.
 */
export const tableDue = (now: number, ok: number | null, kickoff: number | null) =>
  ok == null || now - ok >= TABLE_MAX_AGE || (kickoff != null && ok < kickoff + 4 * HOUR && now - ok >= TABLE_MATCH_AGE);

/** Downloads one competition's table and scorers. A failure leaves what is stored, and the competition stays due. */
async function refreshTable(c: Comp, season: number, sum: SyncSummary) {
  await setState(`tablesTried:${c.ext}`, iso());
  let complete = true;
  const failed = (what: string, e: unknown) => { complete = false; sum.errors.push(`${what} ${c.slug}: ${(e as Error).message}`); };
  try { sum.standings += await syncStandings(c, season); } catch (e) { failed('standings', e); }
  try { sum.scorers += await syncScorers(c, season); } catch (e) { failed('scorers', e); }
  if (complete) await setState(`tablesOk:${c.ext}`, iso());
}

/**
 * Downloads the tables that are out of date: those the provider turned away last time, and those with a match since. A
 * couple per run, so requests are never sent in a burst; the ones waiting longest go first.
 */
export async function refreshDueTables(sum: SyncSummary, limit = 2): Promise<void> {
  if ((requestsRemaining() ?? Infinity) < 300) return;
  const [state, played] = await Promise.all([
    query<{ key: string; value: string }>(`SELECT key, value FROM job_state WHERE key LIKE 'tables%'`),
    query<{ ext: number; kickoff: string }>(
      `SELECT l.ext_id AS ext, max(m.kickoff_at) AS kickoff FROM matches m JOIN leagues l ON l.id = m.league_id
        WHERE l.ext_id IN (SELECT value FROM json_each(?)) AND m.status <> 'upcoming' AND m.kickoff_at BETWEEN ? AND ?
        GROUP BY l.ext_id`, [list(CURATED_IDS), ago(12 * HOUR), iso()]),
  ]);
  const at = new Map(state.map((r) => [r.key, Date.parse(r.value)]));
  const kicked = new Map(played.map((r) => [r.ext, Date.parse(r.kickoff)]));
  const due = COMPETITIONS
    .filter((c) => tableDue(Date.now(), at.get(`tablesOk:${c.ext}`) ?? null, kicked.get(c.ext) ?? null))
    .sort((a, b) => (at.get(`tablesTried:${a.ext}`) ?? 0) - (at.get(`tablesTried:${b.ext}`) ?? 0))
    .slice(0, limit);
  for (const c of due) await refreshTable(c, seasonFor(), sum);
}

// ---------------------------------------------------------------- analysis (every match gets looked at)

const MODEL_VERSION = 3;
/** Running share of each market among the tips chosen so far in this run (applied once there are enough to be meaningful). */
class TipMix {
  private counts = new Map<Market, number>();
  private total = 0;
  add(m: Market) { this.counts.set(m, (this.counts.get(m) ?? 0) + 1); this.total++; }
  shares(): Partial<Record<Market, number>> {
    if (this.total < 20) return {};
    return Object.fromEntries([...this.counts].map(([m, n]) => [m, n / this.total]));
  }
}
const startOfDay = (t: number) => Math.floor(t / DAY) * DAY;
const round2 = (x: number) => Math.round(x * 100) / 100;

interface Analysis {
  id: string;
  /** null = no usable data. */
  tip: { market: Market; score: number; conf: Partial<Record<Market, number>>; outcome: 'won' | 'lost' | null } | null;
  /** What the tip was calculated from (null with no tip). */
  model?: { xg: [number, number]; inputs: ModelInputs };
}

/**
 * Stores every market's calibrated confidence and publishes exactly one tip per match. A prediction for a match that had
 * already started is a backtest: its ratings were fitted only on results from before that day, but it was not made ahead
 * of kickoff, so it never counts toward the published accuracy.
 */
async function storeAnalyses(analyses: Analysis[]): Promise<void> {
  const unrated = analyses.filter((a) => !a.tip).map((a) => a.id);
  const rated = analyses.filter((a) => a.tip);
  const predictions = rated.flatMap(({ id, tip }) =>
    (Object.entries(tip!.conf) as [Market, number][]).map(([market, c]) => [id, market, c, market === tip!.market]));
  const writes: Statement[] = [];
  if (unrated.length) {
    writes.push(
      // A not-yet-started match that can no longer be rated must not keep a tip from an older model.
      [`DELETE FROM match_predictions WHERE match_id IN
          (SELECT id FROM matches WHERE status = 'upcoming' AND id IN (SELECT value FROM json_each(?)))`, [list(unrated)]],
      [`UPDATE matches SET analysis_status = 'insufficient', model_version = ?, pick_score = NULL,
               home_xg = NULL, away_xg = NULL, model_inputs = NULL
         WHERE id IN (SELECT value FROM json_each(?))`, [MODEL_VERSION, list(unrated)]],
    );
  }
  if (rated.length) {
    writes.push(
      ['DELETE FROM match_predictions WHERE match_id IN (SELECT value FROM json_each(?))', [list(rated.map((a) => a.id))]],
      [`INSERT INTO match_predictions (match_id, market, confidence, is_selected)
        SELECT ${[0, 1, 2, 3].map(col).join(', ')} FROM json_each(?)`, [list(predictions)]],
      [`UPDATE matches SET analysis_status = 'picked', pick_score = j.score, predicted_at = ?1, model_version = ?2,
               tip_outcome = coalesce(j.outcome, matches.tip_outcome), home_xg = j.hxg, away_xg = j.axg, model_inputs = j.inputs
          FROM (SELECT ${col(0)} AS id, ${col(1)} AS score, ${col(2)} AS outcome, ${col(3)} AS hxg, ${col(4)} AS axg,
                       ${col(5)} AS inputs FROM json_each(?3)) AS j
         WHERE matches.id = j.id`,
        [iso(), MODEL_VERSION, list(rated.map((a) => [a.id, a.tip!.score, a.tip!.outcome,
          a.model ? round2(a.model.xg[0]) : null, a.model ? round2(a.model.xg[1]) : null,
          a.model ? JSON.stringify(a.model.inputs) : null]))]],
    );
  }
  await batch(writes);
}

/**
 * Looks at every match that has no current prediction: upcoming ones within 48 h (8 days for the curated
 * competitions) and anything that started in the last 3 days. Team ratings come from the downloaded results;
 * when a team has none and the match is still ahead, the provider's team-form data is the fallback. A match with no
 * usable data is marked "insufficient" and is not shown on the site.
 */
export async function analysePending(sum: SyncSummary, limit = 2500) {
  const rows = await query<any>(
    `SELECT m.id, m.ext_id, m.status, m.kickoff_at, m.home_score, m.away_score, m.ht_home_score, m.ht_away_score, m.corners_home, m.corners_away, m.corners_ht_home, m.corners_ht_away, m.tip_outcome,
            ht.ext_id AS home_ext, at.ext_id AS away_ext, l.training_synced_at, l.ext_id AS league_ext
       FROM matches m JOIN leagues l ON l.id = m.league_id
       JOIN teams ht ON ht.id = m.home_team_id JOIN teams at ON at.id = m.away_team_id
      WHERE m.ext_id IS NOT NULL AND l.ext_id IN (SELECT value FROM json_each(?1)) AND (
            (m.status = 'upcoming' AND m.kickoff_at > ?2 AND (m.analysis_status IS NULL OR m.model_version < ?3)
              AND (m.kickoff_at < ?4 OR (l.ext_id IN (SELECT value FROM json_each(?5)) AND m.kickoff_at < ?6)))
         OR (m.status IN ('live','ended') AND m.kickoff_at > ?7
              AND NOT EXISTS (SELECT 1 FROM match_predictions p WHERE p.match_id = m.id AND p.is_selected = 1)))
      ORDER BY m.kickoff_at LIMIT ?8`,
    [list(PUBLISHED_LEAGUE_IDS), iso(), MODEL_VERSION, ahead(48 * HOUR), list(CURATED_IDS), ahead(8 * DAY), ago(3 * DAY), limit]);
  if (!rows.length) return;
  const book = await RatingBook.load();
  const cornerBook = await RatingBook.load({ corners: true });
  const cal = await getCalibration(true);
  const mix = new TipMix();
  const analyses: Analysis[] = [];
  for (const m of rows) {
    try {
      const upcoming = m.status === 'upcoming';
      const asOf = upcoming ? Date.now() : startOfDay(Date.parse(m.kickoff_at));
      // A league with too little history on file is not modelled at all (no ratings, no provider fallback).
      const thin = !hasEnoughHistory(m.league_ext, book.byLeague.get(m.league_ext)?.length ?? 0);
      if (thin && upcoming && !m.training_synced_at) continue; // history not downloaded yet: look again next run
      const rated = thin ? null : book.predict(m.home_ext, m.away_ext, asOf);
      let xg = rated?.xg ?? null;
      let inputs: ModelInputs | null = rated ? { source: 'ratings', rho: cal.rho, ...rated.inputs } : null;
      // Cup and international ties: a side rated mainly in a competition we do not publish (a lower division) has too little behind it.
      if (xg && [m.home_ext, m.away_ext].some((t) => { const lg = book.leagueOf(t, asOf); return lg != null && !isPublishedLeague(lg); })) xg = null;
      if (!xg && upcoming && !thin) {
        if (!m.training_synced_at) continue; // history not downloaded yet: look again next run
        if ((requestsRemaining() ?? Infinity) > 300) {
          const t = (await fb<any>('/predictions', { fixture: m.ext_id }))[0]?.teams;
          xg = t ? xgFromProviderStats(t.home, t.away) : null;
          inputs = xg ? { source: 'form', rho: cal.rho } : null;
        }
      }
      if (!xg) { analyses.push({ id: m.id, tip: null }); continue; }
      // Corners come from their own ratings; a match without enough corner history simply has no corner markets.
      const corners = thin ? null : cornerBook.predict(m.home_ext, m.away_ext, asOf, CORNER_BOUNDS)?.xg ?? null;
      if (corners && inputs?.source === 'ratings') inputs = { ...inputs, corners };
      const conf = publishable(calibrate({
        ...footballMarketConfidence(xg[0], xg[1], cal.rho, cal.htShare),
        ...(corners ? cornerConfidence(corners[0], corners[1], cal.cornerDisp) : {}),
        ...(corners ? halfCornerConfidence(corners[0], corners[1], cal.htCornerShare, cal.htCornerDisp) : {}),
      }, cal), cal);
      const tip = chooseTip(conf, cal.base, config.MIN_TIP_CONFIDENCE, mix.shares())!;
      mix.add(tip.market);
      const won = m.status === 'ended' && m.tip_outcome === 'pending'
        ? evaluateRow(tip.market, m) : null;
      analyses.push({
        id: m.id, tip: { market: tip.market, score: tip.score, conf, outcome: won === null ? null : won ? 'won' : 'lost' },
        model: { xg, inputs: inputs! },
      });
    } catch (e) {
      sum.errors.push(`analyse ${m.ext_id}: ${(e as Error).message}`);
    }
  }
  for (const part of chunks(analyses, 200)) {
    try {
      await storeAnalyses(part);
      for (const a of part) {
        if (!a.tip) continue;
        sum.analysed++;
        sum.picked++;
        if (a.tip.outcome) sum.settled++;
      }
    } catch (e) {
      sum.errors.push(`analyse: ${(e as Error).message}`);
    }
  }
}

/** Form, recent games and head-to-head for every shown match, so no page waits on the provider. */
export async function refreshInsights(sum: SyncSummary) {
  try { sum.insights = await prefetchInsights(sum.errors); }
  catch (e) { sum.errors.push(`insights: ${(e as Error).message}`); }
}

/** Bookmaker odds for every upcoming predicted match. A failure here never blocks the rest of the sync. */
export async function refreshOdds(sum: SyncSummary) {
  if (!config.ODDS_SYNC_ENABLED) return;
  try { sum.odds = await syncOdds(sum.errors, { season: seasonFor(), curated: CURATED_IDS }); }
  catch (e) { sum.errors.push(`odds: ${(e as Error).message}`); }
}

/** The scheduled refresh asks for odds twice a day: they cost a request for every ten fixtures, for each kind of bet. */
export async function refreshOddsIfDue(sum: SyncSummary) {
  const last = await getState('oddsAt');
  if (last && Date.now() - Date.parse(last) < 11 * HOUR) return;
  const before = sum.errors.length;
  await refreshOdds(sum);
  if (sum.errors.length === before) await setState('oddsAt', iso()); // a failed download is tried again next time
}

/** Marks the selected tip won/lost once a match has ended with a score; never touches editor-set results. */
async function settleEnded(matchIds: string[]): Promise<number> {
  if (!matchIds.length) return 0;
  const rows = await query<MatchFacts & { id: string; market: Market }>(
    `SELECT m.id, m.home_score, m.away_score, m.ht_home_score, m.ht_away_score, m.corners_home, m.corners_away,
            m.corners_ht_home, m.corners_ht_away, p.market
       FROM matches m JOIN match_predictions p ON p.match_id = m.id AND p.is_selected = 1
      WHERE m.id IN (SELECT value FROM json_each(?)) AND m.status = 'ended' AND m.tip_outcome = 'pending'`, [list(matchIds)]);
  const results = rows.flatMap((r) => {
    const won = evaluateRow(r.market, r);
    return won === null ? [] : [[r.id, won ? 'won' : 'lost']];
  });
  if (!results.length) return 0;
  await run(
    `UPDATE matches SET tip_outcome = j.outcome, updated_at = ?1
       FROM (SELECT ${col(0)} AS id, ${col(1)} AS outcome FROM json_each(?2)) AS j
      WHERE matches.id = j.id`, [iso(), list(results)]);
  return results.length;
}

// ---------------------------------------------------------------- fixtures

/** Stores a list of provider fixtures: their competitions, clubs and matches, and settles the tips of finished ones. */
export async function upsertFixtures(fixtures: any[], sum: SyncSummary): Promise<void> {
  const dropped: number[] = [];
  const kept: { fx: any; status: Statuses; short: string }[] = [];
  for (const fx of fixtures) {
    const short: string = fx.fixture.status.short;
    const status = mapStatus(short);
    if (status === 'skip') continue;
    if (status === 'drop') { dropped.push(fx.fixture.id); continue; }
    if (!isPublishedLeague(fx.league?.id)) continue; // lower divisions and other thin competitions are not stored at all
    if (!fx.teams?.home?.id || !fx.teams?.away?.id) continue;
    kept.push({ fx, status, short });
  }
  if (dropped.length) await run('DELETE FROM matches WHERE ext_id IN (SELECT value FROM json_each(?))', [list(dropped)]);

  for (const part of chunks(kept, 500)) {
    const leagues = new Map(part.map(({ fx }) => [fx.league.id, fx.league]));
    const matches = part.flatMap(({ fx, status, short }) => {
      const hs = status === 'upcoming' ? null : fx.goals.home;
      const as = status === 'upcoming' ? null : fx.goals.away;
      if (status === 'ended' && (hs == null || as == null)) return []; // not settled by the provider yet
      // The half-time score is only final once the match is over.
      const hth = status === 'ended' ? fx.score?.halftime?.home ?? null : null;
      const hta = status === 'ended' ? fx.score?.halftime?.away ?? null : null;
      return [[fx.fixture.id, fx.league.id, fx.teams.home.id, fx.teams.away.id, iso(fx.fixture.date), status, hs, as,
        clockFor(short, fx.fixture.status.elapsed, fx.fixture.status.extra), fx.fixture.venue?.name ?? null, fx.fixture.venue?.city ?? null, hth, hta]];
    });
    const results = await batch([
      leagueStatement([...leagues.values()]),
      ...teamStatements(part.flatMap(({ fx }) => [fx.teams.home, fx.teams.away].map((team) => ({ team, leagueExt: fx.league.id })))),
      [`INSERT INTO matches (ext_id, sport, league_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, clock, venue_name, venue_city, ht_home_score, ht_away_score)
        SELECT ${col(0)}, 'football', l.id, h.id, a.id, ${col(4)}, ${col(5)}, ${col(6)}, ${col(7)}, ${col(8)}, ${col(9)}, ${col(10)}, ${col(11)}, ${col(12)}
          FROM json_each(?) JOIN leagues l ON l.ext_id = ${col(1)}
          JOIN teams h ON h.ext_id = ${col(2)} JOIN teams a ON a.ext_id = ${col(3)}
         WHERE h.id <> a.id
        ON CONFLICT (ext_id) DO UPDATE SET league_id = excluded.league_id, kickoff_at = excluded.kickoff_at,
          status = excluded.status, home_score = excluded.home_score, away_score = excluded.away_score,
          clock = excluded.clock, venue_name = COALESCE(excluded.venue_name, venue_name), venue_city = COALESCE(excluded.venue_city, venue_city),
          ht_home_score = COALESCE(excluded.ht_home_score, ht_home_score), ht_away_score = COALESCE(excluded.ht_away_score, ht_away_score),
          updated_at = excluded.updated_at
        RETURNING id, status`, [list(matches)]],
    ]);
    const stored = results[results.length - 1].rows as { id: string; status: string }[];
    sum.fixtures += stored.length;
    sum.settled += await settleEnded(stored.filter((m) => m.status === 'ended').map((m) => m.id));
  }
}

// ---------------------------------------------------------------- match detail (events, lineups, stats)

const POS: Record<string, 'GK' | 'DEF' | 'MID' | 'FWD'> = { G: 'GK', D: 'DEF', M: 'MID', F: 'FWD' };
const STAT_LABELS: [string, string, boolean][] = [
  ['Ball Possession', 'Ball Possession', true],
  ['Total Shots', 'Total Shots', false],
  ['Shots on Goal', 'Shots on Target', false],
  ['Corner Kicks', 'Corner Kicks', false],
  ['Fouls', 'Fouls', false],
];

/** Writes one match's events, line-ups and statistics from the provider's copy of the fixture. */
async function storeDetail(m: { id: string; home_ext: number; hasLineups: boolean }, fx: any) {
  const events: any[] = fx?.events ?? [];
  const stats: any[] = fx?.statistics ?? [];
  const lineups: any[] = m.hasLineups ? [] : fx?.lineups ?? [];
  const writes: Statement[] = [];
  const evRows: unknown[][] = [];
  for (const e of events) {
    const kind = e.type === 'Goal' && e.detail !== 'Missed Penalty' ? 'goal'
      : e.type === 'Card' ? (e.detail === 'Yellow Card' ? 'yellow' : 'red') : null;
    if (!kind || !e.player?.name) continue;
    const minute = `${e.time.elapsed}${e.time.extra ? '+' + e.time.extra : ''}'`;
    evRows.push([e.team.id === m.home_ext ? 'home' : 'away', minute, kind, e.player.name, evRows.length]);
  }
  if (events.length) {
    writes.push(
      ['DELETE FROM match_events WHERE match_id = ?', [m.id]],
      [`INSERT INTO match_events (match_id, side, minute, kind, player, sort)
        SELECT ?1, ${[0, 1, 2, 3, 4].map(col).join(', ')} FROM json_each(?2)`, [m.id, list(evRows)]],
    );
  }
  for (const l of lineups) {
    if (!l.startXI?.length) continue;
    const players = l.startXI.map((p: any) => ({
      number: p.player.number, name: p.player.name, line: POS[p.player.pos] ?? 'MID', photo: playerPhoto(p.player.id),
    }));
    writes.push([
      `INSERT INTO match_lineups (match_id, side, formation, players) VALUES (?,?,?,?)
       ON CONFLICT (match_id, side) DO UPDATE SET formation = excluded.formation, players = excluded.players`,
      [m.id, l.team.id === m.home_ext ? 'home' : 'away', l.formation ?? '', JSON.stringify(players)]]);
  }
  const home = stats.find((s) => s.team.id === m.home_ext);
  const away = stats.find((s) => s.team.id !== m.home_ext && s !== home);
  if (home && away) {
    const val = (side: any, type: string) => {
      const v = side.statistics.find((x: any) => x.type === type)?.value;
      if (v == null) return 0;
      return typeof v === 'string' ? parseFloat(v.replace('%', '')) || 0 : Number(v) || 0;
    };
    for (const [i, [type, label, pct]] of STAT_LABELS.entries()) {
      writes.push([
        `INSERT INTO match_stats (match_id, label, home_value, away_value, is_percent, sort) VALUES (?,?,?,?,?,?)
         ON CONFLICT (match_id, label) DO UPDATE SET home_value = excluded.home_value, away_value = excluded.away_value`,
        [m.id, label, val(home, type), val(away, type), pct, i]]);
    }
  }
  // A finished match's corners are final; during play they are only the count so far.
  const corners = ['FT', 'AET', 'PEN'].includes(fx?.fixture?.status?.short) ? cornersOf(fx) : null;
  if (corners) writes.push(['UPDATE matches SET corners_home = ?, corners_away = ?, corners_checked_at = ? WHERE id = ?', [corners[0], corners[1], iso(), m.id]]);
  writes.push(['UPDATE matches SET details_synced_at = ? WHERE id = ?', [iso(), m.id]]);
  await batch(writes);
}

/**
 * Events, statistics and line-ups of some matches. A fixture asked for by id carries all three and one request takes 20
 * ids, so a whole round of games costs one request instead of three per game. Returns the matches that could not be stored.
 */
async function syncMatchDetails(matches: any[]): Promise<string[]> {
  const failed: string[] = [];
  for (const part of chunks(matches, 20)) {
    const found = await fb<any>('/fixtures', { ids: part.map((m) => m.ext_id).join('-'), timezone: 'UTC' });
    const byExt = new Map(found.map((f) => [f.fixture.id, f]));
    for (const m of part) {
      await storeDetail(m, byExt.get(m.ext_id)).catch((e) => failed.push(`detail ${m.ext_id}: ${(e as Error).message}`));
    }
  }
  return failed;
}

const DETAIL_SELECT = `
  SELECT m.id, m.ext_id, m.status, m.kickoff_at, m.details_synced_at, ht.ext_id AS home_ext,
         EXISTS (SELECT 1 FROM match_lineups l WHERE l.match_id = m.id) AS "hasLineups"
    FROM matches m JOIN teams ht ON ht.id = m.home_team_id`;

/** Does this match's events / line-ups / stats need refreshing right now? */
function detailStale(m: any): boolean {
  const age = m.details_synced_at ? Date.now() - new Date(m.details_synced_at).getTime() : Infinity;
  const kickoff = new Date(m.kickoff_at).getTime();
  if (m.status === 'live') return age > 60_000;
  if (m.status === 'ended') return !m.details_synced_at || (new Date(m.details_synced_at).getTime() < kickoff + 3 * HOUR && age > 5 * 60_000);
  return kickoff - Date.now() < 100 * 60_000 && !m.hasLineups && age > 5 * 60_000; // line-ups appear about an hour before
}

/** Lazy per-match refresh used when someone opens a match, so we never bulk-fetch details for hundreds of games. */
export async function ensureMatchDetail(matchId: string): Promise<void> {
  if (!footballApiEnabled()) return;
  try {
    const m = await queryOne<any>(`${DETAIL_SELECT} WHERE m.id = ?`, [matchId]);
    if (!m?.ext_id || !m.home_ext || !detailStale(m)) return;
    if ((requestsRemaining() ?? Infinity) < 200) return;
    // Claim the match first, so people opening it at the same moment cause one download.
    const claimed = await run('UPDATE matches SET details_synced_at = ? WHERE id = ? AND details_synced_at IS ?',
      [iso(), matchId, m.details_synced_at]);
    if (!claimed) return;
    try {
      const [failed] = await syncMatchDetails([m]);
      if (failed) throw new Error(failed);
    } catch (e) {
      await run('UPDATE matches SET details_synced_at = ? WHERE id = ?', [m.details_synced_at, matchId]);
      throw e;
    }
  } catch (e) {
    console.error(`[sync] match ${matchId}: ${(e as Error).message}`); // the page still shows what is stored
  }
}

/** Competitions whose line-ups and live stats are refreshed in the background (the rest are fetched when a match is opened). */
const WATCHED_IDS: number[] = [...new Set([...CURATED_IDS, ...PRIORITY])];

/**
 * Background detail refresh for the watched competitions: games in play, just finished, or about to start and still without
 * line-ups. Everything else is fetched on demand.
 */
export async function syncDetails(sum: SyncSummary, limit = 40) {
  const rows = (await query<any>(
    `${DETAIL_SELECT} JOIN leagues l ON l.id = m.league_id
      WHERE m.ext_id IS NOT NULL AND l.ext_id IN (SELECT value FROM json_each(?))
        AND (m.status = 'live' OR m.kickoff_at BETWEEN ? AND ?)
      ORDER BY (m.status = 'live') DESC, m.kickoff_at DESC LIMIT ?`,
    [list(WATCHED_IDS), ago(48 * HOUR), ahead(100 * 60_000), limit * 3])).filter(detailStale).slice(0, limit);
  if (!rows.length) return;
  if ((requestsRemaining() ?? Infinity) < 300) { sum.errors.push('Stopped detail sync: daily request budget low'); return; }
  try {
    const failed = await syncMatchDetails(rows);
    sum.errors.push(...failed);
    const upcoming = rows.filter((m) => m.status === 'upcoming').length;
    sum.lineups += upcoming;
    sum.detailMatches += rows.length - upcoming;
  } catch (e) {
    sum.errors.push(`details: ${(e as Error).message}`);
  }
}

// ---------------------------------------------------------------- orchestration

/**
 * A long job is a list of phases. Each phase runs on its own as a Workflow step (so it gets its own time limit and can be
 * retried), or one after the other with `runPhases`. `state` carries what a later phase needs from an earlier one.
 */
export interface JobState {
  newResults?: number;
  trainedLeagues?: number;
  report?: { matches: number; brierRaw: number | null; brierCalibrated: number | null; rho: number | null };
}
export type Phase = [name: string, run: (sum: SyncSummary, state: JobState) => Promise<void>];

export async function runPhases(phases: Phase[], sum: SyncSummary = emptySummary(), state: JobState = {}) {
  for (const [, phase] of phases) await phase(sum, state);
  return sum;
}

async function exclusive<T extends SyncSummary>(sum: T, job: () => Promise<unknown>): Promise<T> {
  if (!footballApiEnabled()) { sum.errors.push('API_FOOTBALL_KEY is not set'); return sum; }
  const lock = await acquireLock();
  if (!lock) { sum.errors.push('A sync is already running'); return sum; }
  try {
    await job();
    sum.requestsRemaining = requestsRemaining();
    return sum;
  } finally {
    await releaseLock(lock);
  }
}

async function tables(comps: readonly Comp[], sum: SyncSummary) {
  const season = seasonFor();
  await ensureLeagues();
  for (const c of comps) await refreshTable(c, season, sum);
}

/** The next 7 days of the given curated competitions. */
async function lookAhead(comps: readonly Comp[], sum: SyncSummary) {
  const season = seasonFor();
  const from = isoDay(new Date()), to = isoDay(new Date(Date.now() + 7 * DAY));
  for (const c of comps) {
    try { await upsertFixtures(await fb<any>('/fixtures', { league: c.ext, season, from, to, timezone: 'UTC' }), sum); }
    catch (e) { sum.errors.push(`fixtures ${c.slug}: ${(e as Error).message}`); }
  }
}

/**
 * Full refresh: curated tables + scorers, every football fixture of the last 2 and next 2 days (all competitions),
 * the 7-day window for curated competitions, then analysis of every unreviewed upcoming match.
 */
export function fullPhases(opts: { backDays?: number; aheadDays?: number } = {}): Phase[] {
  return [
    ['tables', (sum) => tables(COMPETITIONS, sum)],
    ['fixtures', async (sum) => {
      // Every football match worldwide, day by day.
      for (let d = -(opts.backDays ?? 2); d <= (opts.aheadDays ?? 2); d++) {
        try { await upsertFixtures(await fb<any>('/fixtures', { date: isoDay(new Date(Date.now() + d * DAY)), timezone: 'UTC' }), sum); }
        catch (e) { sum.errors.push(`fixtures ${d}: ${(e as Error).message}`); }
      }
      await lookAhead(COMPETITIONS, sum);
      sum.leagues = (await queryOne<{ n: number }>('SELECT count(*) AS n FROM leagues WHERE ext_id IS NOT NULL'))!.n;
    }],
    // Download results history for every competition shown, learn how reliable the model is, then predict everything.
    ['training', async (sum) => {
      const tr = await syncTraining(sum.errors);
      sum.trainedLeagues = tr.leagues; sum.trainingResults = tr.results;
      await backfillTrainingCorners(sum.errors);
      await backfillTrainingHalfCorners(sum.errors);
      try { await trainCalibrationIfStale(); } catch (e) { sum.errors.push(`calibration: ${(e as Error).message}`); }
    }],
    ['stale', async (sum) => { await refreshStale(sum, true); }],
    ['predictions', (sum) => analysePending(sum)],
    ['odds', refreshOddsIfDue],
    ['insights', refreshInsights],
    ['details', (sum) => syncDetails(sum)],
    ['corner tips', settleCornerTips],
  ];
}

export function fullSync(opts: { backDays?: number; aheadDays?: number } = {}): Promise<SyncSummary> {
  const sum = emptySummary();
  return exclusive(sum, async () => {
    await setState('lastFullAt', iso());
    await runPhases(fullPhases(opts), sum);
  });
}

/**
 * Refreshes only some curated competitions (provider ids): standings, top scorers, the next 7 days of fixtures,
 * then predictions. Used after adding a competition, without re-running the whole worldwide sweep.
 */
export function syncCurated(only: number[]): Promise<SyncSummary> {
  const sum = emptySummary();
  const comps = COMPETITIONS.filter((x) => only.includes(x.ext));
  return exclusive(sum, async () => {
    await tables(comps, sum);
    await lookAhead(comps, sum);
    await analysePending(sum);
    await refreshOdds(sum);
  });
}

/** Looks up fixtures by provider id, 20 to a request, and stores them. */
async function refreshByIds(ids: number[], sum: SyncSummary) {
  const found: any[] = [];
  for (const part of chunks(ids, 20)) {
    try { found.push(...(await fb<any>('/fixtures', { ids: part.join('-'), timezone: 'UTC' }))); }
    catch (e) { sum.errors.push(`fixtures by id: ${(e as Error).message}`); }
  }
  await upsertFixtures(found, sum);
}

/**
 * Matches that kicked off over 3 hours ago (up to 3 days) but are still not marked finished - typically because a run was
 * missed when they ended. Looked up at most every 30 minutes; a result lands in the normal upsert, which also settles the
 * tip. Returns how many matches were refreshed.
 */
export async function refreshStale(sum: SyncSummary, force = false): Promise<number> {
  const last = await getState('lastStaleAt');
  if (!force && last && Date.now() - Date.parse(last) < 30 * 60_000) return 0;
  await setState('lastStaleAt', iso());
  const stale = await query<{ ext_id: number }>(
    `SELECT ext_id FROM matches WHERE ext_id IS NOT NULL AND status <> 'ended' AND kickoff_at BETWEEN ? AND ?
      ORDER BY kickoff_at LIMIT 400`, [ago(3 * DAY), ago(3 * HOUR)]);
  if (stale.length) await refreshByIds(stale.map((m) => m.ext_id), sum);
  return stale.length;
}

/**
 * Brings scores up to date, asking the provider only while a tracked game is (or should be) in play: one request for
 * everything in play, plus a look-up by id for games that need one.
 */
async function updateScores(sum: SyncSummary) {
  const watch = await query<{ ext_id: number; status: Statuses; kickoff_at: string; updated_at: string }>(
    `SELECT ext_id, status, kickoff_at, updated_at FROM matches
      WHERE ext_id IS NOT NULL AND status <> 'ended' AND kickoff_at BETWEEN ? AND ?`,
    [ago(4 * HOUR), ahead(10 * 60_000)]);
  if (!watch.length) return;
  const live = await fb<any>('/fixtures', { live: 'all' });
  await upsertFixtures(live, sum);
  const seen = new Set(live.map((f) => f.fixture.id));
  // A game that was on and is no longer listed has finished: fetch its result at once. One whose kick-off has passed
  // without ever being listed is usually late or postponed, so it is only asked about now and then.
  const overdue = (w: (typeof watch)[number]) => w.kickoff_at < ago(5 * 60_000) && w.updated_at < ago(10 * 60_000);
  await refreshByIds(watch.filter((w) => !seen.has(w.ext_id) && (w.status === 'live' || overdue(w))).map((w) => w.ext_id), sum);
}

/** Fetches the corners of matches that just ended and settles the corner tips among them. */
export async function settleCornerTips(sum: SyncSummary): Promise<void> {
  const fetched = [...await settleCorners(sum.errors), ...await settleHalfCorners(sum.errors)];
  // Corners can also arrive with a match's statistics, so tips whose corners are already stored are settled here too.
  const stored = await query<{ id: string }>(
    `SELECT m.id FROM matches m JOIN match_predictions p ON p.match_id = m.id AND p.is_selected = 1
      WHERE m.status = 'ended' AND m.tip_outcome = 'pending' AND m.kickoff_at > ?
        AND ((p.market LIKE 'corners%' AND m.corners_home IS NOT NULL AND m.corners_away IS NOT NULL)
          OR (p.market LIKE 'ht_corners%' AND m.corners_ht_home IS NOT NULL AND m.corners_ht_away IS NOT NULL))`, [ago(3 * DAY)]);
  const ids = [...new Set([...fetched, ...stored.map((r) => r.id)])];
  if (ids.length) sum.settled += await settleEnded(ids);
}

/**
 * The scores alone, without the lock. A full refresh or retraining holds it for several minutes, and live games must
 * not stand still meanwhile.
 */
export async function scoreTick(): Promise<SyncSummary> {
  const sum = emptySummary();
  if (!footballApiEnabled()) return sum;
  try { await updateScores(sum); } catch (e) { sum.errors.push((e as Error).message); }
  sum.requestsRemaining = requestsRemaining();
  return sum;
}

/** The usual two-minute poll: scores first, so they are not the request the per-minute limit turns away. */
export function liveTick(): Promise<SyncSummary> {
  const sum = emptySummary();
  if (!footballApiEnabled()) return Promise.resolve(sum);
  return exclusive(sum, async () => {
    try {
      await updateScores(sum);
      await refreshStale(sum);
      await refreshDueTables(sum);
      await syncDetails(sum); // also picks up line-ups before anything is in play
      await settleCornerTips(sum);
    } catch (e) {
      sum.errors.push((e as Error).message);
    }
  });
}

// ---------------------------------------------------------------- daily retraining

/**
 * Learns from finished matches and predicts the coming ones again. Run once a day after the day's games are done:
 *  1. download every result finished since the last download (yesterday's and today's matches),
 *  2. refit the backtest and calibration curves on all results, so the ratings, the Dixon-Coles parameter and the
 *     per-market reliability all include them,
 *  3. predict every not-yet-started match again with the new ratings (published tips of finished games are never changed),
 *  4. drop data past its retention window and log what happened to `model_runs`.
 */
export function retrainPhases(trigger: 'nightly' | 'manual'): Phase[] {
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return [
    ['results', async (sum, state) => {
      // Leagues refreshed within the last 2 hours are skipped; everything else is topped up.
      const tr = await syncTraining(sum.errors, 400, 2);
      sum.trainedLeagues = tr.leagues; sum.trainingResults = tr.results;
      state.newResults = tr.results; state.trainedLeagues = tr.leagues;
    }],
    // Corners are not in the results list: they are fetched afterwards, newest first, a limited number of requests a night.
    ['corners', async (sum) => { await backfillTrainingCorners(sum.errors); }],
    // First-half corners come one match to a request, so they get a step of their own.
    ['half-time corners', async (sum) => { await backfillTrainingHalfCorners(sum.errors); }],
    ['calibrate', async (_sum, state) => {
      const report = await trainCalibration();
      state.report = {
        matches: report.matches,
        brierRaw: mean(report.markets.map((m) => m.brierRaw)),
        brierCalibrated: mean(report.markets.map((m) => m.brierCalibrated)),
        rho: report.dixonColes?.rho ?? null,
      };
      await run(`UPDATE matches SET analysis_status = NULL, model_version = 0
                  WHERE ext_id IS NOT NULL AND status = 'upcoming' AND kickoff_at > ?`, [iso()]);
    }],
    ['predictions', (sum) => analysePending(sum)],
    ['record', async (sum, state) => {
      const pruned = await pruneOldData().catch((e) => { sum.errors.push(`prune: ${(e as Error).message}`); return null; });
      const acc = await accuracySnapshot();
      await run(
        `INSERT INTO model_runs (trigger, new_results, leagues, held_out, brier_raw, brier_cal, rho, repredicted, accuracy_30d, settled_30d, pruned, db_bytes)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [trigger, state.newResults ?? 0, state.trainedLeagues ?? 0, state.report?.matches || null, state.report?.brierRaw ?? null,
         state.report?.brierCalibrated ?? null, state.report?.rho ?? null, sum.analysed, acc.accuracy30d, acc.picks30d,
         pruned?.total ?? null, await databaseBytes()]);
    }],
  ];
}

export async function retrainModel(trigger: 'nightly' | 'manual' = 'manual'): Promise<SyncSummary & { newResults: number }> {
  const sum = Object.assign(emptySummary(), { newResults: 0 });
  const state: JobState = {};
  return exclusive(sum, async () => {
    await runPhases(retrainPhases(trigger), sum, state);
    sum.newResults = state.newResults ?? 0;
  });
}

/** True once per day, after the retraining hour, if no run has happened since that hour. */
export async function retrainDue(now = Date.now()): Promise<boolean> {
  const last = await queryOne<{ ran_at: string | null }>('SELECT max(ran_at) AS ran_at FROM model_runs');
  return dailyRunDue(now, config.RETRAIN_HOUR_UTC, last?.ran_at ? Date.parse(last.ran_at) : null);
}

/**
 * Deletes seeded sample football data (matches with no provider id) so only real data shows.
 * Opt-in: callers decide; it never runs automatically.
 */
export async function purgeSampleFootball(): Promise<{ matches: number; teams: number }> {
  const [m, t] = await batch([
    [`DELETE FROM matches WHERE ext_id IS NULL AND sport = 'football' RETURNING 1 AS n`],
    [`DELETE FROM teams WHERE ext_id IS NULL AND sport = 'football'
         AND NOT EXISTS (SELECT 1 FROM matches x WHERE x.home_team_id = teams.id OR x.away_team_id = teams.id)
         AND NOT EXISTS (SELECT 1 FROM standings s WHERE s.team_id = teams.id)
         AND NOT EXISTS (SELECT 1 FROM scorers c WHERE c.team_id = teams.id)
       RETURNING 1 AS n`],
  ]);
  return { matches: m.rows.length, teams: t.rows.length };
}
