/** Slips: reading selections from the database, saving them and marking them once their matches finish. */
import { ago, batch, col, iso, list, query, queryOne, run, type Statement } from '../db';
import { badRequest, notFound } from '../lib/errors';
import { evaluateRow, MARKET_LABELS, OUTSIDE_SCORE_MODEL, type Market } from '../lib/markets';
import { quote, type Leg } from '../lib/slip';

export interface Pick { matchId: string; market: Market }
export interface SelectionDTO {
  matchId: string | null;
  market: Market;
  label: string;
  probability: number;
  odds: number | null;
  home: string;
  away: string;
  league: string;
  kickoffAt: string;
  outcome: 'pending' | 'won' | 'lost' | 'void';
}

/** The current figures for each pick. Only upcoming matches with a prediction for that market can go on a slip. */
export async function resolvePicks(picks: Pick[]): Promise<(SelectionDTO & Leg)[]> {
  if (new Set(picks.map((p) => `${p.matchId}:${p.market}`)).size !== picks.length) throw badRequest('The same selection is on the slip twice.', 'DUPLICATE');
  const rows = await query<any>(
    `SELECT m.id, m.status, m.kickoff_at, m.home_xg, m.away_xg, m.model_inputs, p.market, p.confidence, o.odds,
            h.name AS home, a.name AS away, l.name AS league
       FROM json_each(?) j
       JOIN matches m ON m.id = json_extract(j.value, '$.matchId')
       JOIN match_predictions p ON p.match_id = m.id AND p.market = json_extract(j.value, '$.market')
       JOIN teams h ON h.id = m.home_team_id JOIN teams a ON a.id = m.away_team_id JOIN leagues l ON l.id = m.league_id
       LEFT JOIN match_odds o ON o.match_id = m.id AND o.market = p.market`, [JSON.stringify(picks)]);
  const found = new Map(rows.map((r) => [`${r.id}:${r.market}`, r]));
  return picks.map((pick) => {
    const r = found.get(`${pick.matchId}:${pick.market}`);
    if (!r) throw badRequest('One of the selections no longer has a prediction. Remove it and try again.', 'UNKNOWN_SELECTION', pick);
    if (r.status !== 'upcoming' || r.kickoff_at <= iso()) {
      throw badRequest(`${r.home} v ${r.away} has already started. Remove it and try again.`, 'STARTED', pick);
    }
    const inputs = r.model_inputs ? JSON.parse(r.model_inputs) : null;
    return {
      matchId: r.id, market: pick.market, label: MARKET_LABELS[pick.market], probability: r.confidence, odds: r.odds ?? null,
      home: r.home, away: r.away, league: r.league, kickoffAt: r.kickoff_at, outcome: 'pending' as const,
      model: inputs && r.home_xg != null && r.away_xg != null ? { xg: [r.home_xg, r.away_xg] as [number, number], rho: inputs.rho } : null,
    };
  });
}

const publicSelection = ({ matchId, market, label, probability, odds, home, away, league, kickoffAt, outcome }: SelectionDTO): SelectionDTO =>
  ({ matchId, market, label, probability, odds, home, away, league, kickoffAt, outcome });

export async function quotePicks(picks: Pick[], stake?: number | null) {
  const legs = await resolvePicks(picks);
  return { selections: legs.map(publicSelection), ...quote(legs, stake) };
}

/** Writes the slip's selections and the figures worked out from them at this moment. */
function selectionWrites(slipId: string, legs: SelectionDTO[]): Statement[] {
  return [
    ['DELETE FROM slip_selections WHERE slip_id = ?', [slipId]],
    [`INSERT INTO slip_selections (slip_id, position, match_id, market, probability, odds, home, away, league, kickoff_at)
      SELECT ?1, ${Array.from({ length: 9 }, (_, i) => col(i)).join(', ')} FROM json_each(?2)`,
    [slipId, list(legs.map((l, i) => [i, l.matchId, l.market, l.probability, l.odds, l.home, l.away, l.league, l.kickoffAt]))]],
  ];
}

export const MAX_SAVED = 100;

export async function createSlip(userId: string, name: string, stake: number | null, picks: Pick[]) {
  const legs = await resolvePicks(picks);
  const count = (await queryOne<{ n: number }>('SELECT count(*) AS n FROM slips WHERE user_id = ?', [userId]))!.n;
  if (count >= MAX_SAVED) throw badRequest(`You can keep up to ${MAX_SAVED} slips. Delete one first.`, 'TOO_MANY');
  const id = crypto.randomUUID();
  await batch([
    ['INSERT INTO slips (id, user_id, name, stake) VALUES (?,?,?,?)', [id, userId, name, stake]],
    ...selectionWrites(id, legs),
  ]);
  return (await listSlips(userId, id))[0];
}

/** A slip can be changed until its first match kicks off; after that it is part of the record. */
export async function updateSlip(userId: string, id: string, name: string, stake: number | null, picks: Pick[]) {
  const [slip] = await listSlips(userId, id);
  if (!slip) throw notFound('Slip not found');
  if (!slip.editable) throw badRequest('This slip can no longer be changed: a match on it has started.', 'LOCKED');
  const legs = await resolvePicks(picks);
  await batch([
    ['UPDATE slips SET name = ?, stake = ?, updated_at = ? WHERE id = ?', [name, stake, iso(), id]],
    ...selectionWrites(id, legs),
  ]);
  return (await listSlips(userId, id))[0];
}

/** Slips with their selections and figures as they were saved. `id` narrows to one. */
export async function listSlips(userId: string, id?: string) {
  await settleSlips(userId);
  const slips = await query<any>(
    `SELECT * FROM slips WHERE user_id = ?1 AND (?2 IS NULL OR id = ?2) ORDER BY created_at DESC LIMIT ${MAX_SAVED}`, [userId, id ?? null]);
  return hydrate(slips);
}

export async function sharedSlip(token: string) {
  const slips = await query<any>('SELECT * FROM slips WHERE share_token = ?', [token]);
  if (slips[0]) await settleSlips(slips[0].user_id);
  return (await hydrate(slips.length ? await query<any>('SELECT * FROM slips WHERE share_token = ?', [token]) : []))[0] ?? null;
}

async function hydrate(slips: any[]) {
  if (!slips.length) return [];
  const rows = await query<any>(
    `SELECT s.*, m.home_xg, m.away_xg, m.model_inputs, m.home_score, m.away_score, m.status AS match_status
       FROM slip_selections s LEFT JOIN matches m ON m.id = s.match_id
      WHERE s.slip_id IN (SELECT value FROM json_each(?)) ORDER BY s.position`, [list(slips.map((s) => s.id))]);
  return slips.map((slip) => {
    const own = rows.filter((r) => r.slip_id === slip.id);
    const legs: (SelectionDTO & Leg & { score: string | null })[] = own.map((r) => {
      const inputs = r.model_inputs ? JSON.parse(r.model_inputs) : null;
      return {
        matchId: r.match_id, market: r.market, label: MARKET_LABELS[r.market as Market], probability: r.probability, odds: r.odds,
        home: r.home, away: r.away, league: r.league, kickoffAt: r.kickoff_at, outcome: r.outcome,
        score: r.match_status === 'ended' && r.home_score != null ? `${r.home_score}-${r.away_score}` : null,
        model: inputs && r.home_xg != null ? { xg: [r.home_xg, r.away_xg] as [number, number], rho: inputs.rho } : null,
      };
    });
    // A removed match still groups on its own, never with another removed one.
    const q = quote(legs.map((l, i) => ({ ...l, matchId: l.matchId ?? `gone-${i}` })), slip.stake);
    return {
      id: slip.id as string, name: slip.name as string, stake: slip.stake as number | null, status: slip.status as string,
      shareToken: slip.share_token as string | null, createdAt: slip.created_at as string,
      editable: slip.status === 'pending' && legs.every((l) => l.outcome === 'pending' && l.kickoffAt > iso()),
      selections: legs.map((l) => ({ ...publicSelection(l), score: l.score })),
      ...q,
    };
  });
}

/**
 * Marks selections whose match has finished, then each slip: lost as soon as one selection is, won when none is left
 * open and none lost, void when nothing on it could be judged. `userId` limits the work to one person's slips.
 */
export async function settleSlips(userId?: string): Promise<number> {
  const open = await query<any>(
    `SELECT s.slip_id, s.position, s.market, s.match_id, s.kickoff_at, m.status, m.home_score, m.away_score, m.ht_home_score, m.ht_away_score,
            m.corners_home, m.corners_away, m.corners_ht_home, m.corners_ht_away
       FROM slip_selections s JOIN slips p ON p.id = s.slip_id LEFT JOIN matches m ON m.id = s.match_id
      WHERE s.outcome = 'pending' AND s.kickoff_at < ?1 AND (?2 IS NULL OR p.user_id = ?2)
        AND (s.match_id IS NULL OR m.status = 'ended') LIMIT 2000`, [iso(), userId ?? null]);
  if (!open.length) return 0;
  // Corners and half-time scores can arrive after the final score: a leg that needs one waits a day for it before it is voided.
  const waitUntil = ago(24 * 3_600_000);
  const marked = open.flatMap((r) => {
    const won = r.match_id ? evaluateRow(r.market, r) : null;
    if (won === null && r.match_id && OUTSIDE_SCORE_MODEL.includes(r.market) && r.kickoff_at > waitUntil) return [];
    return [[r.slip_id, r.position, won === null ? 'void' : won ? 'won' : 'lost']];
  });
  if (!marked.length) return 0;
  const slips = list([...new Set(marked.map((r) => r[0]))]);
  await batch([
    [`UPDATE slip_selections SET outcome = ${col(2)} FROM json_each(?) WHERE slip_selections.slip_id = ${col(0)} AND slip_selections.position = ${col(1)}`, [list(marked)]],
    [`UPDATE slips SET updated_at = ?2, status = (
        SELECT CASE WHEN sum(outcome = 'lost') > 0 THEN 'lost' WHEN sum(outcome = 'pending') > 0 THEN 'pending'
                    WHEN sum(outcome = 'won') > 0 THEN 'won' ELSE 'void' END
          FROM slip_selections WHERE slip_id = slips.id)
      WHERE id IN (SELECT value FROM json_each(?1))`, [slips, iso()]],
  ]);
  return marked.length;
}

export const deleteSlip = (userId: string, id: string) => run('DELETE FROM slips WHERE id = ? AND user_id = ?', [id, userId]);
