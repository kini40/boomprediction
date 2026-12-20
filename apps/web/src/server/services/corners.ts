/**
 * Corner counts. The provider's match list has none: a fixture asked for by id carries its statistics, and one request takes
 * 20 ids. Counts are kept on the match (to settle corner tips) and on the downloaded results (for the model to learn from).
 */
import { ago, batch, chunks, col, HOUR, iso, list, query, type Statement } from '../db';
import { fb, requestsRemaining } from '../lib/footballApi';
import { PUBLISHED_LEAGUE_IDS } from '../lib/publishedLeagues';

/** Provider requests one run may spend on old results. Recent results come first, so the history fills in over several nights. */
export const CORNER_BACKFILL_REQUESTS = 100;
/** The history backfill stops when the day's quota is this low, so it never starves the live scores. */
const QUOTA_FLOOR = 2500;

/** [home, away] corners of a finished fixture, or null when the provider has no figure for either side. */
export function cornersOf(fx: any): [number, number] | null {
  const read = (teamId: unknown) => {
    const side = (fx?.statistics ?? []).find((s: any) => s?.team?.id === teamId);
    const v = side?.statistics?.find((x: any) => x?.type === 'Corner Kicks')?.value;
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
    return typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : null;
  };
  const home = read(fx?.teams?.home?.id), away = read(fx?.teams?.away?.id);
  return home == null || away == null ? null : [home, away];
}

/** Asks for up to 20 fixtures and gives each one's corners (null: asked, but the provider has none). */
async function fetchCorners(ids: number[]): Promise<Map<number, [number, number] | null>> {
  const found = await fb<any>('/fixtures', { ids: ids.join('-'), timezone: 'UTC' });
  const byId = new Map(found.map((f) => [f.fixture?.id as number, cornersOf(f)]));
  return new Map(ids.map((id) => [id, byId.get(id) ?? null]));
}

const asRows = (got: Map<number, [number, number] | null>) => [...got].map(([id, c]) => [id, c?.[0] ?? null, c?.[1] ?? null]);

/**
 * Fills in corners for downloaded results that have not been asked about, newest first. Spends at most `maxRequests`
 * requests. Returns how many results now have corners.
 */
export async function backfillTrainingCorners(errors: string[], maxRequests = CORNER_BACKFILL_REQUESTS): Promise<number> {
  const todo = await query<{ fixture_ext: number }>(
    'SELECT fixture_ext FROM training_results WHERE corners_checked = 0 ORDER BY played_at DESC LIMIT ?', [maxRequests * 20]);
  let filled = 0;
  for (const part of chunks(todo.map((r) => r.fixture_ext), 20)) {
    if ((requestsRemaining() ?? Infinity) < QUOTA_FLOOR) { errors.push('Stopped the corner backfill: daily request budget low'); break; }
    try {
      const rows = asRows(await fetchCorners(part));
      await batch([[
        `UPDATE training_results SET ch = j.h, ca = j.a, corners_checked = 1
           FROM (SELECT ${col(0)} AS id, ${col(1)} AS h, ${col(2)} AS a FROM json_each(?)) AS j
          WHERE training_results.fixture_ext = j.id`, [list(rows)]]]);
      filled += rows.filter((r) => r[1] != null).length;
    } catch (e) {
      errors.push(`corners backfill: ${(e as Error).message}`);
      break; // the same trouble would meet the next request: try again on the next run
    }
  }
  return filled;
}

/**
 * Corners of matches that just ended, so their tips can be settled. A match is asked about as soon as it has ended, and
 * again every half hour for 8 hours while the provider has no figure yet. Returns the ids of matches that now have corners.
 */
export async function settleCorners(errors: string[], maxRequests = 3): Promise<string[]> {
  if ((requestsRemaining() ?? Infinity) < 300) return [];
  const todo = await query<{ id: string; ext_id: number }>(
    `SELECT m.id, m.ext_id FROM matches m JOIN leagues l ON l.id = m.league_id
      WHERE m.status = 'ended' AND m.corners_home IS NULL AND m.ext_id IS NOT NULL AND m.kickoff_at > ?1
        AND l.ext_id IN (SELECT value FROM json_each(?2))
        AND (m.corners_checked_at IS NULL OR (m.corners_checked_at < ?3 AND m.kickoff_at > ?4))
      ORDER BY m.kickoff_at LIMIT ?5`,
    [ago(3 * 24 * HOUR), list(PUBLISHED_LEAGUE_IDS), ago(30 * 60_000), ago(8 * HOUR), maxRequests * 20]);
  const done: string[] = [];
  for (const part of chunks(todo, 20)) {
    try {
      const got = await fetchCorners(part.map((m) => m.ext_id));
      const rows = asRows(got);
      const writes: Statement[] = [
        [`UPDATE matches SET corners_home = j.h, corners_away = j.a, corners_checked_at = ?1
            FROM (SELECT ${col(0)} AS id, ${col(1)} AS h, ${col(2)} AS a FROM json_each(?2)) AS j
           WHERE matches.ext_id = j.id`, [iso(), list(rows)]],
        // The same figures are new learning material for the model.
        [`UPDATE training_results SET ch = j.h, ca = j.a, corners_checked = 1
            FROM (SELECT ${col(0)} AS id, ${col(1)} AS h, ${col(2)} AS a FROM json_each(?)) AS j
           WHERE training_results.fixture_ext = j.id AND j.h IS NOT NULL`, [list(rows)]],
      ];
      await batch(writes);
      for (const m of part) if (got.get(m.ext_id)) done.push(m.id);
    } catch (e) {
      errors.push(`corners: ${(e as Error).message}`);
      break;
    }
  }
  return done;
}

// ---------------------------------------------------------------- first-half corners

/** Provider requests one run may spend on the first-half corners of old results (one request per match). */
export const HALF_CORNER_BACKFILL_REQUESTS = 250;

/** [home, away] first-half corners from a `fixtures/statistics?half=true` answer (one entry per team), or null. */
export function halfCornersOf(response: any[] | undefined, homeExt: number, awayExt: number): [number, number] | null {
  const read = (teamId: number) => {
    const side = (response ?? []).find((s: any) => s?.team?.id === teamId);
    const v = side?.statistics_1h?.find((x: any) => x?.type === 'Corner Kicks')?.value;
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
    return typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : null;
  };
  const home = read(homeExt), away = read(awayExt);
  return home == null || away == null ? null : [home, away];
}

const fetchHalfCorners = async (fixtureExt: number, homeExt: number, awayExt: number) =>
  halfCornersOf(await fb<any>('/fixtures/statistics', { fixture: fixtureExt, half: 'true' }), homeExt, awayExt);

/**
 * Fills in first-half corners for downloaded results that have full-match corners but no half figure yet, newest first, one
 * request each (the provider has no batch form). At most `maxRequests`. Returns how many results now have them.
 */
export async function backfillTrainingHalfCorners(errors: string[], maxRequests = HALF_CORNER_BACKFILL_REQUESTS): Promise<number> {
  const todo = await query<{ fixture_ext: number; home_ext: number; away_ext: number }>(
    `SELECT fixture_ext, home_ext, away_ext FROM training_results
      WHERE ch IS NOT NULL AND corners_ht_checked = 0 ORDER BY played_at DESC LIMIT ?`, [maxRequests]);
  let filled = 0;
  // Saved every 25 matches, so a stopped run keeps what it has and a run makes few database calls.
  for (const part of chunks(todo, 25)) {
    if ((requestsRemaining() ?? Infinity) < QUOTA_FLOOR) { errors.push('Stopped the half-time corner backfill: daily request budget low'); break; }
    const rows: unknown[][] = [];
    let failure: string | null = null;
    for (const r of part) {
      try {
        const c = await fetchHalfCorners(r.fixture_ext, r.home_ext, r.away_ext);
        rows.push([r.fixture_ext, c?.[0] ?? null, c?.[1] ?? null]);
        if (c) filled++;
      } catch (e) { failure = (e as Error).message; break; }
    }
    if (rows.length) {
      await batch([[
        `UPDATE training_results SET ch1 = j.h, ca1 = j.a, corners_ht_checked = 1
           FROM (SELECT ${col(0)} AS id, ${col(1)} AS h, ${col(2)} AS a FROM json_each(?)) AS j
          WHERE training_results.fixture_ext = j.id`, [list(rows)]]]);
    }
    if (failure) { errors.push(`half-time corners backfill: ${failure}`); break; }
  }
  return filled;
}

/**
 * First-half corners of matches that have just ended AND need them: their tip, or a saved slip, is on a 1st-half corners
 * market. Asked once the match has ended, and again every half hour for 8 hours while the provider has no figure.
 * Returns the ids of matches that now have them.
 */
export async function settleHalfCorners(errors: string[], maxRequests = 10): Promise<string[]> {
  if ((requestsRemaining() ?? Infinity) < 300) return [];
  const todo = await query<{ id: string; ext_id: number; home_ext: number; away_ext: number }>(
    `SELECT m.id, m.ext_id, ht.ext_id AS home_ext, at.ext_id AS away_ext
       FROM matches m JOIN leagues l ON l.id = m.league_id
       JOIN teams ht ON ht.id = m.home_team_id JOIN teams at ON at.id = m.away_team_id
      WHERE m.status = 'ended' AND m.corners_ht_home IS NULL AND m.ext_id IS NOT NULL AND m.kickoff_at > ?1
        AND l.ext_id IN (SELECT value FROM json_each(?2))
        AND (m.corners_ht_checked_at IS NULL OR (m.corners_ht_checked_at < ?3 AND m.kickoff_at > ?4))
        AND (EXISTS (SELECT 1 FROM match_predictions p WHERE p.match_id = m.id AND p.is_selected = 1 AND p.market LIKE 'ht_corners%')
          OR EXISTS (SELECT 1 FROM slip_selections s WHERE s.match_id = m.id AND s.outcome = 'pending' AND s.market LIKE 'ht_corners%'))
      ORDER BY m.kickoff_at LIMIT ?5`,
    [ago(3 * 24 * HOUR), list(PUBLISHED_LEAGUE_IDS), ago(30 * 60_000), ago(8 * HOUR), maxRequests]);
  const done: string[] = [];
  for (const m of todo) {
    try {
      const c = await fetchHalfCorners(m.ext_id, m.home_ext, m.away_ext);
      const writes: Statement[] = [[
        'UPDATE matches SET corners_ht_home = ?, corners_ht_away = ?, corners_ht_checked_at = ? WHERE id = ?', [c?.[0] ?? null, c?.[1] ?? null, iso(), m.id]]];
      // The same figures are new learning material for the model.
      if (c) writes.push(['UPDATE training_results SET ch1 = ?, ca1 = ?, corners_ht_checked = 1 WHERE fixture_ext = ?', [c[0], c[1], m.ext_id]]);
      await batch(writes);
      if (c) done.push(m.id);
    } catch (e) {
      errors.push(`half-time corners: ${(e as Error).message}`);
      break;
    }
  }
  return done;
}
