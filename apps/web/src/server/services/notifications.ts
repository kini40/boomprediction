/**
 * In-app notifications and the jobs that only need the database. They run on every cron tick whether or not the football
 * provider is reachable.
 */
import type { ScanFilters } from '../../lib/scanner';
import { ago, ahead, batch, DAY, HOUR, iso, list, query, run, type Statement } from '../db';
import { ACTIVE_SUB_SQL } from '../lib/subscription';
import { scan } from './scanner';
import { settleSlips } from './slips';

/** Matches a person follows: saved ones, and those of their favourite teams. Only fixtures around now. */
const FOLLOWED = `
  WITH window AS (SELECT * FROM matches WHERE kickoff_at BETWEEN ?1 AND ?2),
  followed AS (
    SELECT f.user_id, m.id AS match_id, f.created_at AS since FROM favourites f
      JOIN window m ON f.kind = 'team' AND (m.home_team_id = CAST(f.ref AS INTEGER) OR m.away_team_id = CAST(f.ref AS INTEGER))
    UNION ALL
    SELECT s.user_id, m.id, s.created_at FROM saved_matches s JOIN window m ON m.id = s.match_id)`;

/** Only people who have notifications on, and have not switched this kind off. */
const wants = (pref: string, user: string) => `
  EXISTS (SELECT 1 FROM users u LEFT JOIN user_preferences p ON p.user_id = u.id
           WHERE u.id = ${user} AND u.notifications_enabled = 1 AND coalesce(json_extract(p.prefs, '$.notify.${pref}'), 1) = 1)`;

const MATCH_JOIN = `JOIN matches m ON m.id = x.match_id JOIN teams h ON h.id = m.home_team_id JOIN teams a ON a.id = m.away_team_id`;

function fromMatches(kind: string, pref: string, title: string, body: string, where: string, extra = ''): string {
  return `${FOLLOWED}
    INSERT INTO notifications (user_id, kind, title, body, href, dedupe_key)
    SELECT DISTINCT x.user_id, '${kind}', ${title}, ${body}, '/matches/' || m.id, '${kind}:' || m.id
      FROM followed x ${MATCH_JOIN} ${extra}
     WHERE ${where} AND ${wants(pref, 'x.user_id')}
    ON CONFLICT (user_id, dedupe_key) DO NOTHING`;
}

const TEAMS = `h.name || ' v ' || a.name`;

/** Creates whatever notifications are due. Safe to run as often as you like. */
export async function createNotifications(now = Date.now()): Promise<number> {
  const window = [iso(now - DAY), iso(now + 8 * DAY)];
  const writes: Statement[] = [
    // A fixture of a followed team (or a saved one) is less than a day away.
    [fromMatches('soon', 'favouriteFixture', TEAMS, `'Kicks off within a day.'`, `m.status = 'upcoming' AND m.kickoff_at > ?3 AND m.kickoff_at <= ?4`),
      [...window, iso(now), iso(now + DAY)]],
    [fromMatches('lineups', 'lineups', TEAMS, `'Line-ups are out.'`,
      `m.status <> 'ended' AND EXISTS (SELECT 1 FROM match_lineups l WHERE l.match_id = m.id)`), window],
    [fromMatches('kickoff', 'kickoff', TEAMS, `'About to kick off.'`, `m.status <> 'ended' AND m.kickoff_at BETWEEN ?3 AND ?4`),
      [...window, iso(now - 10 * 60_000), iso(now + 15 * 60_000)]],
    // The final score, and whether the tip came in.
    [fromMatches('result', 'result', `h.name || ' ' || m.home_score || '-' || m.away_score || ' ' || a.name`,
      `CASE m.tip_outcome WHEN 'won' THEN 'The AI tip came in.' WHEN 'lost' THEN 'The AI tip did not come in.' ELSE 'Full time.' END`,
      `m.status = 'ended' AND m.home_score IS NOT NULL AND m.kickoff_at > ?3 AND x.since < m.updated_at`), [...window, iso(now - 12 * HOUR)]],
    // A tip published after the person started following the team or competition.
    [`INSERT INTO notifications (user_id, kind, title, body, href, dedupe_key)
      SELECT DISTINCT f.user_id, 'prediction', ${TEAMS}, 'New AI tip published.', '/matches/' || m.id, 'prediction:' || m.id
        FROM favourites f
        JOIN matches m ON m.status = 'upcoming' AND m.kickoff_at BETWEEN ?1 AND ?2 AND m.predicted_at > f.created_at
        JOIN teams h ON h.id = m.home_team_id JOIN teams a ON a.id = m.away_team_id JOIN leagues l ON l.id = m.league_id
       WHERE ((f.kind = 'team' AND (h.id = CAST(f.ref AS INTEGER) OR a.id = CAST(f.ref AS INTEGER))) OR (f.kind = 'league' AND l.slug = f.ref))
         AND EXISTS (SELECT 1 FROM match_predictions p WHERE p.match_id = m.id AND p.is_selected = 1)
         AND ${wants('newPrediction', 'f.user_id')}
      ON CONFLICT (user_id, dedupe_key) DO NOTHING`, [iso(now), iso(now + 8 * DAY)]],
    [`INSERT INTO notifications (user_id, kind, title, body, href, dedupe_key)
      SELECT s.user_id, 'slip', s.name, 'Your slip is settled: ' || s.status || '.', '/slip?tab=saved', 'slip:' || s.id
        FROM slips s WHERE s.status <> 'pending' AND s.updated_at > ?1 AND ${wants('slipSettled', 's.user_id')}
      ON CONFLICT (user_id, dedupe_key) DO NOTHING`, [iso(now - 2 * DAY)]],
  ];
  return (await batch(writes)).reduce((n, r) => n + r.changes, 0);
}

/** Searches looked at per cron run: D1 allows 1000 queries per run and the football sync shares them. */
const ALERTS_PER_RUN = 25;

/**
 * Saved searches with alerts on, for members whose plan is still active: one notification when new fixtures match. Each
 * search is looked at about once an hour, the longest-waiting first.
 */
export async function searchAlerts(now = Date.now()): Promise<number> {
  const searches = await query<{ id: string; user_id: string; name: string; filters: string; notified: string }>(
    `SELECT q.id, q.user_id, q.name, q.filters, q.notified FROM saved_searches q
       JOIN subscriptions s ON s.user_id = q.user_id AND ${ACTIVE_SUB_SQL}
      WHERE q.notify = 1 AND (q.checked_at IS NULL OR q.checked_at <= ?2) AND ${wants('scanner', 'q.user_id')}
      ORDER BY q.checked_at LIMIT ${ALERTS_PER_RUN}`, [iso(), iso(now - HOUR)]);
  if (!searches.length) return 0;
  await run('UPDATE saved_searches SET checked_at = ? WHERE id IN (SELECT value FROM json_each(?))', [iso(now), list(searches.map((s) => s.id))]);
  /** The same filters saved by several people are scanned once. */
  const scans = new Map<string, Promise<string[]>>();
  let sent = 0;
  for (const s of searches) {
    let found = scans.get(s.filters);
    if (!found) {
      // "Today" means something different per person, so an alert looks at everything coming up.
      const { when: _when, ...filters } = JSON.parse(s.filters) as ScanFilters;
      scans.set(s.filters, found = scan(filters).then((r) => r.items.map((i) => i.matchId)));
    }
    const ids = await found;
    const seen = new Set<string>(JSON.parse(s.notified));
    const fresh = ids.filter((id) => !seen.has(id));
    if (!fresh.length) continue;
    await batch([
      [`INSERT INTO notifications (user_id, kind, title, body, href, dedupe_key) VALUES (?, 'scanner', ?, ?, '/scanner', ?)
        ON CONFLICT (user_id, dedupe_key) DO NOTHING`,
        [s.user_id, s.name, `${fresh.length} new fixture${fresh.length === 1 ? '' : 's'} match this saved search.`, `scan:${s.id}:${fresh[0]}`]],
      ['UPDATE saved_searches SET notified = ? WHERE id = ?', [list(ids), s.id]],
    ]);
    sent++;
  }
  return sent;
}

/** What the cron does besides fetching football data. One failing part does not stop the others. */
export async function runLocalJobs(): Promise<void> {
  const part = async (name: string, job: () => Promise<unknown>) => {
    try { await job(); } catch (e) { console.error(`[local jobs] ${name}: ${(e as Error).message}`); }
  };
  await part('settle slips', () => settleSlips());
  await part('notifications', () => createNotifications());
  await part('search alerts', () => searchAlerts());
}
