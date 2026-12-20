/** The match centre's analysis: everything the model can say about a fixture beyond the market list. */
import { query, queryOne } from '../db';
import { evaluateRow, MARKETS, type Market } from '../lib/markets';
import { explain, goalChances, scoreGrid, topScores, type ModelInputs } from '../lib/matchAnalysis';
import { scoreMatrix } from '../lib/predictor';
import { ensureInjuries } from './injuries';

export interface TablePosition { position: number; played: number; points: number }

/** `pro` decides whether the Pro part is built at all: for everyone else it is null, so it never leaves the server. */
export async function getMatchAnalysis(matchId: string, pro: boolean, download = true) {
  const found = await queryOne<any>('SELECT 1 AS n FROM matches WHERE id = ?', [matchId]);
  if (!found) return null;
  if (download) await ensureInjuries(matchId);
  const m = await queryOne<any>(
    `SELECT m.status, m.home_score, m.away_score, m.ht_home_score, m.ht_away_score, m.corners_home, m.corners_away, m.corners_ht_home, m.corners_ht_away, m.home_xg, m.away_xg, m.model_inputs, m.model_version, m.predicted_at,
            m.injuries_synced_at, m.league_id, m.home_team_id, m.away_team_id, ht.name AS home, at.name AS away
       FROM matches m JOIN teams ht ON ht.id = m.home_team_id JOIN teams at ON at.id = m.away_team_id WHERE m.id = ?`, [matchId]);

  const inputs: ModelInputs | null = m.model_inputs ? JSON.parse(m.model_inputs) : null;
  const xg: [number, number] | null = m.home_xg != null && m.away_xg != null && inputs ? [m.home_xg, m.away_xg] : null;
  const matrix = xg ? scoreMatrix(xg[0], xg[1], inputs!.rho) : null;

  const table = await query<any>(
    `WITH ranked AS (
       SELECT team_id, played, points, count(*) OVER () AS teams,
              row_number() OVER (ORDER BY points DESC, goals_for - goals_against DESC, goals_for DESC) AS position
         FROM standings WHERE league_id = ?1)
     SELECT * FROM ranked WHERE team_id IN (?2, ?3)`, [m.league_id, m.home_team_id, m.away_team_id]);
  const position = (team: number): TablePosition | null => {
    const r = table.find((x) => x.team_id === team);
    return r ? { position: r.position, played: r.played, points: r.points } : null;
  };

  // Only players who made the competition's scoring chart are stored; there are no full squad statistics.
  const scorers = await query<any>(
    `SELECT team_id, player_name, goals, assists, photo_url FROM scorers WHERE league_id = ?1 AND team_id IN (?2, ?3)
      ORDER BY goals DESC, assists DESC`, [m.league_id, m.home_team_id, m.away_team_id]);
  const players = (team: number) => scorers.filter((r) => r.team_id === team).slice(0, 3)
    .map((r) => ({ name: r.player_name as string, goals: r.goals as number, assists: r.assists as number, photo: r.photo_url as string | null }));

  const results: Partial<Record<Market, boolean>> = {};
  if (m.status === 'ended') {
    for (const market of MARKETS) {
      const won = evaluateRow(market, m);
      if (won !== null) results[market] = won;
    }
  }

  const injuries = m.injuries_synced_at
    ? {
        checkedAt: m.injuries_synced_at as string,
        items: (await query<any>(
          `SELECT side, player, kind, reason, photo_url AS photo FROM match_injuries WHERE match_id = ? ORDER BY side, kind DESC, player`,
          [matchId])) as { side: 'home' | 'away'; player: string; kind: 'out' | 'doubtful'; reason: string | null; photo: string | null }[],
      }
    : null;

  // Only changes are recorded, so two points mean the price really moved.
  const movement = pro
    ? await query<any>('SELECT market, implied, odds, captured_at AS at FROM odds_history WHERE match_id = ? ORDER BY captured_at', [matchId])
    : null;

  return {
    xg: xg ? { home: xg[0], away: xg[1] } : null,
    source: xg ? inputs!.source : null,
    predictedAt: xg ? (m.predicted_at as string) : null,
    modelVersion: xg ? (m.model_version as number) : null,
    topScores: matrix ? topScores(matrix, 3) : [],
    explanation: xg ? explain(m.home, m.away, xg, inputs!) : [],
    table: table.length ? { home: position(m.home_team_id), away: position(m.away_team_id), teams: table[0].teams as number } : null,
    results,
    injuries,
    movement: movement as { market: string; implied: number; odds: number; at: string }[] | null,
    scorers: scorers.length ? { home: players(m.home_team_id), away: players(m.away_team_id) } : null,
    pro: pro && matrix
      ? {
          grid: scoreGrid(matrix),
          goals: { home: goalChances(matrix, 'home'), away: goalChances(matrix, 'away') },
          ratings: inputs!.source === 'ratings' ? { mu: inputs!.mu, hfa: inputs!.hfa, home: inputs!.home, away: inputs!.away } : null,
        }
      : null,
  };
}
export type MatchAnalysis = NonNullable<Awaited<ReturnType<typeof getMatchAnalysis>>>;
