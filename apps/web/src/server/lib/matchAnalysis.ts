/** What can honestly be said about a prediction, worked out from the figures the goals model used. */
import { MAX_GOALS } from './predictor';

export interface SideRating { att: number; def: number; games: number }
export type ModelInputs =
  | { source: 'ratings'; rho: number; mu: number; hfa: number; home: SideRating; away: SideRating; /** Expected corners for each side, when there was enough corner history. */ corners?: [number, number] }
  /** Too little stored history for ratings: expected goals came from the provider's recent form figures. */
  | { source: 'form'; rho: number };

/** Scorelines shown in the grid run from 0 to this many goals a side. */
export const GRID_GOALS = 5;
const pct1 = (p: number) => Math.round(p * 1000) / 10;

export function topScores(matrix: number[][], n: number) {
  return matrix
    .flatMap((row, home) => row.map((p, away) => ({ home, away, p })))
    .sort((a, b) => b.p - a.p || a.home + a.away - (b.home + b.away))
    .slice(0, n)
    .map(({ home, away, p }) => ({ home, away, pct: pct1(p) }));
}

export function scoreGrid(matrix: number[][]) {
  const shown = matrix.slice(0, GRID_GOALS + 1).map((row) => row.slice(0, GRID_GOALS + 1));
  const inside = shown.reduce((s, row) => s + row.reduce((t, p) => t + p, 0), 0);
  return { cells: shown.map((row) => row.map(pct1)), otherPct: pct1(Math.max(0, 1 - inside)) };
}

/** Chance of a side scoring 0, 1, 2, 3 and 4 or more goals. */
export function goalChances(matrix: number[][], side: 'home' | 'away'): number[] {
  const exact = Array.from({ length: MAX_GOALS + 1 }, (_, g) =>
    side === 'home' ? matrix[g].reduce((s, p) => s + p, 0) : matrix.reduce((s, row) => s + row[g], 0));
  return [...exact.slice(0, 4), exact.slice(4).reduce((s, p) => s + p, 0)].map(pct1);
}

const compare = (ratio: number, verb: string) => {
  const d = Math.round((ratio - 1) * 100);
  return Math.abs(d) < 5 ? `${verb} about as many as an average side` : `${verb} ${Math.abs(d)}% ${d > 0 ? 'more' : 'fewer'} than an average side`;
};
/** Below this many games behind a rating, say so. */
const FEW_GAMES = 10;

export function explain(home: string, away: string, xg: [number, number], inputs: ModelInputs): string[] {
  const out = [`The goals model expects ${xg[0].toFixed(2)} goals for ${home} and ${xg[1].toFixed(2)} for ${away}.`];
  if (inputs.source === 'form') {
    out.push('There are too few stored results to rate these teams, so the estimate comes from the data provider’s recent form figures.');
    return out;
  }
  for (const [name, r] of [[home, inputs.home], [away, inputs.away]] as const) {
    out.push(`In their competition, ${name} ${compare(r.att, 'score')} and ${compare(r.def, 'concede')}.`);
  }
  if (inputs.hfa > 1.02) out.push(`Playing at home adds to ${home}’s figure and takes from ${away}’s.`);
  const games = Math.min(inputs.home.games, inputs.away.games);
  if (games < FEW_GAMES) out.push(`One side has only ${games} matches behind its rating, so treat this prediction with more caution.`);
  return out;
}
