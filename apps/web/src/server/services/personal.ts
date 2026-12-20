/** Favourites, preferences, saved and recently viewed matches, and the personal dashboard. */
import { ahead, DAY, iso, list, query, queryOne, run } from '../db';
import { badRequest, notFound } from '../lib/errors';
import { MARKETS, SPORTS } from '../lib/markets';
import { listMatches, type MatchDTO } from './matches';

export const KINDS = ['team', 'league', 'market', 'sport'] as const;
export type Kind = (typeof KINDS)[number];
const MAX_PER_KIND = 100;

export interface Favourites {
  teams: { id: number; name: string; logoUrl: string | null }[];
  leagues: { slug: string; name: string; country: string | null }[];
  markets: string[];
  sports: string[];
}

export async function getFavourites(userId: string): Promise<Favourites> {
  const [teams, leagues, rest] = await Promise.all([
    query<any>(`SELECT t.id, t.name, t.logo_url AS "logoUrl" FROM favourites f JOIN teams t ON t.id = CAST(f.ref AS INTEGER)
                 WHERE f.user_id = ? AND f.kind = 'team' ORDER BY t.name`, [userId]),
    query<any>(`SELECT l.slug, l.name, l.country FROM favourites f JOIN leagues l ON l.slug = f.ref
                 WHERE f.user_id = ? AND f.kind = 'league' ORDER BY l.name`, [userId]),
    query<{ kind: string; ref: string }>(`SELECT kind, ref FROM favourites WHERE user_id = ? AND kind IN ('market','sport') ORDER BY ref`, [userId]),
  ]);
  return { teams, leagues, markets: rest.filter((r) => r.kind === 'market').map((r) => r.ref), sports: rest.filter((r) => r.kind === 'sport').map((r) => r.ref) };
}

async function exists(kind: Kind, ref: string): Promise<boolean> {
  if (kind === 'market') return (MARKETS as readonly string[]).includes(ref);
  if (kind === 'sport') return (SPORTS as readonly string[]).includes(ref);
  return !!(await queryOne(kind === 'team' ? 'SELECT 1 AS n FROM teams WHERE id = CAST(? AS INTEGER) AND CAST(id AS TEXT) = ?2' : 'SELECT 1 AS n FROM leagues WHERE slug = ?',
    kind === 'team' ? [ref, ref] : [ref]));
}

export async function addFavourite(userId: string, kind: Kind, ref: string) {
  if (!(await exists(kind, ref))) throw notFound('There is nothing to follow by that name');
  const n = (await queryOne<{ n: number }>('SELECT count(*) AS n FROM favourites WHERE user_id = ? AND kind = ?', [userId, kind]))!.n;
  if (n >= MAX_PER_KIND) throw badRequest(`You can follow up to ${MAX_PER_KIND}.`, 'TOO_MANY');
  await run('INSERT INTO favourites (user_id, kind, ref) VALUES (?,?,?) ON CONFLICT DO NOTHING', [userId, kind, ref]);
}
export const removeFavourite = (userId: string, kind: Kind, ref: string) =>
  run('DELETE FROM favourites WHERE user_id = ? AND kind = ? AND ref = ?', [userId, kind, ref]);

// ---------------------------------------------------------------- preferences

export const NOTIFY_KINDS = ['newPrediction', 'favouriteFixture', 'lineups', 'kickoff', 'result', 'slipSettled', 'scanner'] as const;
export interface Preferences { notify: Record<(typeof NOTIFY_KINDS)[number], boolean>; hideOdds: boolean }

const defaults = (): Preferences => ({ notify: Object.fromEntries(NOTIFY_KINDS.map((k) => [k, true])) as Preferences['notify'], hideOdds: false });

export async function getPreferences(userId: string): Promise<Preferences> {
  const row = await queryOne<{ prefs: string }>('SELECT prefs FROM user_preferences WHERE user_id = ?', [userId]);
  const stored = row ? JSON.parse(row.prefs) : {};
  const d = defaults();
  return { notify: { ...d.notify, ...stored.notify }, hideOdds: stored.hideOdds ?? d.hideOdds };
}

export async function setPreferences(userId: string, change: { notify?: Partial<Preferences['notify']>; hideOdds?: boolean }) {
  const now = await getPreferences(userId);
  const next: Preferences = { notify: { ...now.notify, ...change.notify }, hideOdds: change.hideOdds ?? now.hideOdds };
  await run(
    `INSERT INTO user_preferences (user_id, prefs, updated_at) VALUES (?1, ?2, ?3)
     ON CONFLICT (user_id) DO UPDATE SET prefs = excluded.prefs, updated_at = excluded.updated_at`, [userId, JSON.stringify(next), iso()]);
  return next;
}

// ---------------------------------------------------------------- saved and viewed

export async function saveMatch(userId: string, matchId: string) {
  if (!(await queryOne('SELECT 1 AS n FROM matches WHERE id = ?', [matchId]))) throw notFound('Match not found');
  await run('INSERT INTO saved_matches (user_id, match_id) VALUES (?,?) ON CONFLICT DO NOTHING', [userId, matchId]);
}
export const unsaveMatch = (userId: string, matchId: string) => run('DELETE FROM saved_matches WHERE user_id = ? AND match_id = ?', [userId, matchId]);

export async function recordView(userId: string, matchId: string) {
  await run(
    `INSERT INTO recently_viewed (user_id, match_id, viewed_at) SELECT ?1, id, ?3 FROM matches WHERE id = ?2
     ON CONFLICT (user_id, match_id) DO UPDATE SET viewed_at = excluded.viewed_at`, [userId, matchId, iso()]);
}

/** Matches in the order of `ids`. */
async function inOrder(ids: string[]): Promise<MatchDTO[]> {
  if (!ids.length) return [];
  const by = new Map((await listMatches({ ids, limit: ids.length })).items.map((m) => [m.id, m]));
  return ids.flatMap((id) => by.get(id) ?? []);
}
const idsOf = async (sql: string, params: unknown[]) => (await query<{ id: string }>(sql, params)).map((r) => r.id);

export async function dashboard(userId: string) {
  const [saved, recent, followed, markets] = await Promise.all([
    idsOf(`SELECT s.match_id AS id FROM saved_matches s JOIN matches m ON m.id = s.match_id WHERE s.user_id = ?
            ORDER BY m.status = 'ended', CASE WHEN m.status = 'ended' THEN -unixepoch(m.kickoff_at) ELSE unixepoch(m.kickoff_at) END LIMIT 24`, [userId]),
    idsOf('SELECT match_id AS id FROM recently_viewed WHERE user_id = ? ORDER BY viewed_at DESC LIMIT 8', [userId]),
    idsOf(`SELECT m.id FROM matches m JOIN leagues l ON l.id = m.league_id
            WHERE m.status <> 'ended' AND m.kickoff_at BETWEEN ?2 AND ?3
              AND EXISTS (SELECT 1 FROM match_predictions p WHERE p.match_id = m.id AND p.is_selected = 1)
              AND EXISTS (SELECT 1 FROM favourites f WHERE f.user_id = ?1 AND (
                    (f.kind = 'team' AND CAST(f.ref AS INTEGER) IN (m.home_team_id, m.away_team_id)) OR (f.kind = 'league' AND f.ref = l.slug)))
            ORDER BY EXISTS (SELECT 1 FROM favourites t WHERE t.user_id = ?1 AND t.kind = 'team'
                              AND CAST(t.ref AS INTEGER) IN (m.home_team_id, m.away_team_id)) DESC, m.kickoff_at LIMIT 12`,
    [userId, iso(Date.now() - DAY / 8), ahead(8 * DAY)]),
    query<{ id: string; market: string; confidence: number }>(
      `SELECT m.id, p.market, p.confidence FROM matches m JOIN match_predictions p ON p.match_id = m.id
         JOIN favourites f ON f.user_id = ?1 AND f.kind = 'market' AND f.ref = p.market
        WHERE m.status = 'upcoming' AND m.kickoff_at BETWEEN ?2 AND ?3 ORDER BY p.confidence DESC LIMIT 10`, [userId, iso(), ahead(2 * DAY)]),
  ]);
  const marketMatches = new Map((await inOrder([...new Set(markets.map((r) => r.id))])).map((m) => [m.id, m]));
  return {
    saved: await inOrder(saved),
    recent: await inOrder(recent),
    followed: await inOrder(followed),
    /** The strongest upcoming figures in the person's favourite markets. */
    markets: markets.flatMap((r) => {
      const m = marketMatches.get(r.id);
      return m ? [{ matchId: r.id, home: m.home.name, away: m.away.name, league: m.league.name, kickoffAt: m.kickoffAt, market: r.market, probability: r.confidence }] : [];
    }),
  };
}
