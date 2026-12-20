import { ago, ahead, batch, chunks, col, DAY, iso, list, query, queryOne, type Statement } from '../db';
import { fb, footballApiEnabled, requestsRemaining } from '../lib/footballApi';
import {
  buildPreview, letterFor, summariseForm, summariseH2h,
  type FormSummary, type H2HSummary, type Letter, type PastResult,
} from '../lib/insights';
import { getMatch } from './matches';

const FINISHED = new Set(['FT', 'AET', 'PEN']);
/** A team's last games are re-downloaded once it has played since, or after this long regardless. */
const TEAM_MAX_AGE = 3 * DAY;
/** Meetings between two sides change only when they play each other, so they are kept much longer. */
const H2H_MAX_AGE = 14 * DAY;
/** Downloads are saved in groups of this many, so a long prefetch stays within D1's queries-per-run limit. */
const SAVE_EVERY = 40;

export interface RecentRow extends PastResult {
  /** Result from the team's point of view, and whether it played at home. */
  result: Letter;
  atHome: boolean;
}
/** `complete` is false when this team's own games have never been downloaded (it then shows no form rather than a partial picture). */
export interface TeamInsights { id: number; name: string; complete: boolean; form: FormSummary; recent: RecentRow[] }
export interface InsightsDTO {
  /** false for matches without provider data (sample matches, other sports). */
  available: boolean;
  home: TeamInsights | null;
  away: TeamInsights | null;
  h2h: { summary: H2HSummary; meetings: PastResult[] } | null;
  preview: string | null;
}

// ---------------------------------------------------------------- download

/**
 * Teams (provider ids) whose last games must be downloaded: never fetched, older than 3 days, or played a match that
 * has finished since the last download. A team that has not played costs nothing to keep.
 */
export async function staleTeams(exts: number[]): Promise<number[]> {
  if (!exts.length) return [];
  const rows = await query<{ ext: number }>(
    `SELECT t.value AS ext FROM json_each(?1) t
       LEFT JOIN insights_sync s ON s.key = 'team:' || t.value
      WHERE s.key IS NULL OR s.synced_at < ?2
         OR EXISTS (SELECT 1 FROM teams tm JOIN matches m ON m.home_team_id = tm.id OR m.away_team_id = tm.id
                     WHERE tm.ext_id = t.value AND m.status = 'ended'
                       AND strftime('%Y-%m-%dT%H:%M:%fZ', m.kickoff_at, '+2 hours') > s.synced_at)`,
    [list(exts), ago(TEAM_MAX_AGE)]);
  return rows.map((r) => r.ext);
}

const pairKey = (a: number, b: number) => [a, b].sort((x, y) => x - y).join('-');

/** Which of these pair keys were downloaded recently enough to keep. */
async function freshPairs(keys: string[]): Promise<Set<string>> {
  const rows = await query<{ key: string }>(
    'SELECT key FROM insights_sync WHERE key IN (SELECT value FROM json_each(?)) AND synced_at > ?',
    [list(keys.map((k) => `h2h:${k}`)), ago(H2H_MAX_AGE)]);
  return new Set(rows.map((r) => r.key.slice(4)));
}
const pairIsStale = async (a: number, b: number) => !(await freshPairs([pairKey(a, b)])).has(pairKey(a, b));

interface Download { key: string; fixtures: any[] }

/** Saves downloaded results and marks their keys as synced, all in one query. */
async function save(downloads: Download[]): Promise<void> {
  if (!downloads.length) return;
  const rows = new Map<number, unknown[]>();
  for (const f of downloads.flatMap((d) => d.fixtures)) {
    if (!FINISHED.has(f.fixture?.status?.short) || f.goals?.home == null || f.goals?.away == null || !f.teams?.home?.id || !f.teams?.away?.id) continue;
    rows.set(f.fixture.id, [f.fixture.id, iso(f.fixture.date), f.league?.name ?? 'Unknown', f.league?.logo ?? null,
      f.teams.home.id, f.teams.home.name, f.teams.home.logo ?? null, f.teams.away.id, f.teams.away.name, f.teams.away.logo ?? null,
      f.goals.home, f.goals.away, f.score?.halftime?.home ?? null, f.score?.halftime?.away ?? null]);
  }
  const writes: Statement[] = chunks([...rows.values()], 1000).map((part) => [
    `INSERT INTO past_results (fixture_ext, played_at, league_name, league_logo, home_ext, home_name, home_logo,
                               away_ext, away_name, away_logo, hg, ag, ht_home, ht_away)
     SELECT ${Array.from({ length: 14 }, (_, i) => col(i)).join(', ')} FROM json_each(?) WHERE true
     ON CONFLICT (fixture_ext) DO UPDATE SET hg = excluded.hg, ag = excluded.ag, ht_home = excluded.ht_home, ht_away = excluded.ht_away,
       league_name = excluded.league_name, league_logo = excluded.league_logo,
       home_name = excluded.home_name, home_logo = excluded.home_logo, away_name = excluded.away_name, away_logo = excluded.away_logo`,
    [list(part)]]);
  writes.push([
    `INSERT INTO insights_sync (key, synced_at) SELECT value, ? FROM json_each(?) WHERE true
     ON CONFLICT (key) DO UPDATE SET synced_at = excluded.synced_at`, [iso(), list(downloads.map((d) => d.key))]]);
  await batch(writes);
}

/** Fetches one key from the provider. Null on failure: the key stays unmarked, so the next view or prefetch tries again. */
async function download(key: string, job: () => Promise<any[]>): Promise<Download | null> {
  try {
    return { key, fixtures: await job() };
  } catch (e) {
    console.error(`[insights] ${key}: ${(e as Error).message}`);
    return null;
  }
}
const teamJob = (ext: number) => download(`team:${ext}`, () => fb('/fixtures', { team: ext, last: 10, timezone: 'UTC' }));
const pairJob = (a: number, b: number) =>
  download(`h2h:${pairKey(a, b)}`, () => fb('/fixtures/headtohead', { h2h: `${a}-${b}`, last: 10, timezone: 'UTC' }));
const saveAll = async (jobs: Promise<Download | null>[]) => save((await Promise.all(jobs)).filter((d): d is Download => !!d));

/**
 * Makes sure the data for one fixture is downloaded. Normally the background prefetch has already done it and this costs
 * nothing; it matters for a match that appeared since the last refresh. A provider failure is logged, not thrown.
 */
export async function ensureInsights(homeExt: number, awayExt: number): Promise<void> {
  if (!footballApiEnabled()) return;
  if ((requestsRemaining() ?? Infinity) < 300) return; // keep the daily budget for the sync
  const stale = await staleTeams([homeExt, awayExt]);
  const jobs = stale.map(teamJob);
  if (await pairIsStale(homeExt, awayExt)) jobs.push(pairJob(homeExt, awayExt));
  await saveAll(jobs);
}

/**
 * Downloads form, recent games and meetings for every shown match (the next 8 days and the last 2), soonest first, so no
 * page waits on the provider. Only stale data is fetched, so after the first run a refresh costs roughly one request per
 * team that has played since. Returns the number of provider requests made.
 */
export async function prefetchInsights(errors: string[], maxRequests = 1800): Promise<number> {
  if (!footballApiEnabled()) return 0;
  const ms = await query<{ he: number; ae: number }>(
    `SELECT ht.ext_id AS he, at.ext_id AS ae
       FROM matches m JOIN teams ht ON ht.id = m.home_team_id JOIN teams at ON at.id = m.away_team_id
      WHERE m.sport = 'football' AND m.analysis_status = 'picked' AND ht.ext_id IS NOT NULL AND at.ext_id IS NOT NULL
        AND m.kickoff_at BETWEEN ? AND ?
      ORDER BY (m.kickoff_at < ?), m.kickoff_at`, [ago(2 * DAY), ahead(8 * DAY), iso()]);
  const stale = new Set(await staleTeams([...new Set(ms.flatMap((m) => [m.he, m.ae]))]));
  const donePairs = await freshPairs([...new Set(ms.map((m) => pairKey(m.he, m.ae)))]);
  const doneTeams = new Set<number>();
  let used = 0;
  let pending: Download[] = [];
  const flush = async () => { const part = pending; pending = []; await save(part); };
  /** Returns false once the request budget is spent. */
  const take = async (job: () => Promise<Download | null>) => {
    if (used >= maxRequests || (requestsRemaining() ?? Infinity) < 1500) return false;
    used++;
    const done = await job();
    if (done) pending.push(done);
    if (pending.length >= SAVE_EVERY) await flush();
    return true;
  };
  const stopped = async () => {
    errors.push('Stopped insights prefetch: request budget reached; it continues next refresh');
    await flush();
    return used;
  };
  // Soonest matches first: for each, its two teams, then the pair.
  for (const m of ms) {
    for (const t of [m.he, m.ae]) {
      if (!stale.has(t) || doneTeams.has(t)) continue;
      doneTeams.add(t);
      if (!(await take(() => teamJob(t)))) return stopped();
    }
    const key = pairKey(m.he, m.ae);
    if (donePairs.has(key)) continue;
    donePairs.add(key);
    if (!(await take(() => pairJob(m.he, m.ae)))) return stopped();
  }
  await flush();
  return used;
}

// ---------------------------------------------------------------- read

const toResult = (r: any): PastResult => ({
  fixtureExt: r.fixture_ext, playedAt: r.played_at, league: r.league_name, leagueLogo: r.league_logo,
  home: { ext: r.home_ext, name: r.home_name, logo: r.home_logo },
  away: { ext: r.away_ext, name: r.away_name, logo: r.away_logo },
  hg: r.hg, ag: r.ag, htHome: r.ht_home, htAway: r.ht_away,
});

/** A team's last 10 games before `before` (newest first), from any competition. */
async function lastGames(team: number, before: string): Promise<PastResult[]> {
  const rows = await query(
    `SELECT * FROM past_results WHERE (home_ext = ?1 OR away_ext = ?1) AND played_at < ?2 ORDER BY played_at DESC LIMIT 10`, [team, before]);
  return rows.map(toResult);
}

/** Form, head-to-head, recent matches and the written preview for a match, as they stood before kickoff. */
export async function getInsights(matchId: string, download = true): Promise<InsightsDTO | null> {
  const m = await queryOne<any>(
    `SELECT m.sport, m.kickoff_at, ht.ext_id AS home_ext, ht.name AS home_name, at.ext_id AS away_ext, at.name AS away_name, l.name AS league
       FROM matches m JOIN teams ht ON ht.id = m.home_team_id JOIN teams at ON at.id = m.away_team_id JOIN leagues l ON l.id = m.league_id
      WHERE m.id = ?`, [matchId]);
  if (!m) return null;
  const none: InsightsDTO = { available: false, home: null, away: null, h2h: null, preview: null };
  if (m.sport !== 'football' || !m.home_ext || !m.away_ext) return none;

  if (download) await ensureInsights(m.home_ext, m.away_ext);
  const kickoff: string = m.kickoff_at;
  const synced = new Set((await query<{ key: string }>(
    'SELECT key FROM insights_sync WHERE key IN (?, ?)', [`team:${m.home_ext}`, `team:${m.away_ext}`])).map((r) => r.key));
  const [homeRows, awayRows, meetRows] = await Promise.all([
    synced.has(`team:${m.home_ext}`) ? lastGames(m.home_ext, kickoff) : Promise.resolve([]),
    synced.has(`team:${m.away_ext}`) ? lastGames(m.away_ext, kickoff) : Promise.resolve([]),
    query(
      `SELECT * FROM past_results WHERE played_at < ?3
          AND ((home_ext = ?1 AND away_ext = ?2) OR (home_ext = ?2 AND away_ext = ?1)) ORDER BY played_at DESC LIMIT 10`,
      [m.home_ext, m.away_ext, kickoff]),
  ]);
  if (!homeRows.length && !awayRows.length && !meetRows.length) return none;

  const team = (id: number, name: string, rows: PastResult[]): TeamInsights => ({
    id, name, complete: synced.has(`team:${id}`), form: summariseForm(id, rows, Date.parse(kickoff)),
    recent: rows.map((r) => ({ ...r, result: letterFor(id, r), atHome: r.home.ext === id })),
  });
  const home = team(m.home_ext, m.home_name, homeRows), away = team(m.away_ext, m.away_name, awayRows);
  const meetings = meetRows.map(toResult);
  const h2h = { summary: summariseH2h(m.home_ext, meetings), meetings };

  const full = await getMatch(matchId);
  const tip = full?.tip ?? null;
  const preview = buildPreview({
    league: m.league, home: { name: m.home_name, form: home.form }, away: { name: m.away_name, form: away.form }, h2h: h2h.summary,
    tip: tip ? { label: tip.label, confidence: tip.confidence, odds: tip.odds ? { price: tip.odds.price, bookmaker: tip.odds.bookmaker, implied: tip.odds.implied, edge: tip.odds.edge } : null } : null,
  });
  return { available: true, home, away, h2h, preview };
}

// ---------------------------------------------------------------- research (no fixture needed)

/** A team's form on its own: downloads its last games when stale, then summarises them. `complete` is false when they are not available. */
export async function getTeamForm(ext: number, name: string): Promise<TeamInsights> {
  if (footballApiEnabled() && (requestsRemaining() ?? Infinity) >= 300 && (await staleTeams([ext])).length) await saveAll([teamJob(ext)]);
  const synced = !!(await queryOne('SELECT 1 AS n FROM insights_sync WHERE key = ?', [`team:${ext}`]));
  const rows = synced ? await lastGames(ext, ahead(DAY)) : [];
  return {
    id: ext, name, complete: synced, form: summariseForm(ext, rows, Date.now()),
    recent: rows.map((r) => ({ ...r, result: letterFor(ext, r), atHome: r.home.ext === ext })),
  };
}

/** The last meetings of two sides, from the point of view of `a`. */
export async function getHeadToHead(a: number, b: number): Promise<{ summary: H2HSummary; meetings: PastResult[] }> {
  if (footballApiEnabled() && (requestsRemaining() ?? Infinity) >= 300 && (await pairIsStale(a, b))) await saveAll([pairJob(a, b)]);
  const rows = await query(
    `SELECT * FROM past_results WHERE (home_ext = ?1 AND away_ext = ?2) OR (home_ext = ?2 AND away_ext = ?1) ORDER BY played_at DESC LIMIT 10`, [a, b]);
  const meetings = rows.map(toResult);
  return { summary: summariseH2h(a, meetings), meetings };
}
