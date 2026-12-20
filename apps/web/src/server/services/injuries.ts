/** Team news: who the data provider lists as missing or doubtful. Downloaded when a match close to kickoff is opened. */
import { batch, col, DAY, HOUR, iso, list, queryOne } from '../db';
import { fb, footballApiEnabled, requestsRemaining } from '../lib/footballApi';

const LOOK_AHEAD = 3 * DAY;
const MAX_AGE = 4 * HOUR;
const RETRY_AFTER = 15 * 60_000;
/** Matches being downloaded, or whose download just failed: not asked for again until this time (per server instance). */
const waitUntil = new Map<string, number>();

export async function ensureInjuries(matchId: string): Promise<void> {
  if (!footballApiEnabled()) return;
  try {
    const m = await queryOne<{ ext_id: number | null; status: string; kickoff_at: string; injuries_synced_at: string | null; home_ext: number; away_ext: number }>(
      `SELECT m.ext_id, m.status, m.kickoff_at, m.injuries_synced_at, ht.ext_id AS home_ext, at.ext_id AS away_ext
         FROM matches m JOIN teams ht ON ht.id = m.home_team_id JOIN teams at ON at.id = m.away_team_id WHERE m.id = ?`, [matchId]);
    if (!m?.ext_id || m.status !== 'upcoming' || Date.parse(m.kickoff_at) - Date.now() > LOOK_AHEAD) return;
    if (m.injuries_synced_at && Date.now() - Date.parse(m.injuries_synced_at) < MAX_AGE) return;
    if ((requestsRemaining() ?? Infinity) < 500) return; // keep the daily budget for the sync
    if ((waitUntil.get(matchId) ?? 0) > Date.now()) return;
    waitUntil.set(matchId, Date.now() + RETRY_AFTER);
    const rows = (await fb<any>('/injuries', { fixture: m.ext_id })).flatMap((r) => {
      const side = r.team?.id === m.home_ext ? 'home' : r.team?.id === m.away_ext ? 'away' : null;
      if (!side || !r.player?.name) return [];
      return [[matchId, side, r.player.name, r.player.type === 'Questionable' ? 'doubtful' : 'out', r.player.reason ?? null, r.player.photo ?? null]];
    });
    // "Checked at" is written with the list, so the page never says "none listed" before the answer is in.
    await batch([
      ['DELETE FROM match_injuries WHERE match_id = ?', [matchId]],
      [`INSERT INTO match_injuries (match_id, side, player, kind, reason, photo_url)
        SELECT ${[0, 1, 2, 3, 4, 5].map(col).join(', ')} FROM json_each(?) WHERE true ON CONFLICT DO NOTHING`, [list(rows)]],
      ['UPDATE matches SET injuries_synced_at = ? WHERE id = ?', [iso(), matchId]],
    ]);
    waitUntil.delete(matchId);
  } catch (e) {
    console.error(`[injuries] match ${matchId}: ${(e as Error).message}`); // the page still shows what is stored
  }
}
