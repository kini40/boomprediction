/**
 * The arithmetic of a slip. Selections from different matches are treated as independent. Selections from the same match
 * are not: their joint chance comes from the model's table of scorelines.
 */
import { evaluateMarket, MARKET_LABELS, OUTSIDE_SCORE_MODEL, type Market } from './markets';
import { scoreMatrix } from './predictor';

export interface Leg {
  matchId: string;
  market: Market;
  /** The calibrated probability, in percent. */
  probability: number;
  odds: number | null;
  home: string;
  away: string;
  /** Expected goals and low-score correction, when the prediction recorded them. */
  model: { xg: [number, number]; rho: number } | null;
}
export interface SlipQuote {
  /** Percent, or null when it cannot be worked out honestly. */
  combinedProbability: number | null;
  combinedOdds: number | null;
  returns: { stake: number; payout: number; profit: number } | null;
  warnings: { kind: 'correlated' | 'contradiction' | 'no_joint' | 'no_odds' | 'long_shot'; text: string }[];
}

/** Total probability of the scorelines on which every one of these markets happens. */
function jointRaw(matrix: number[][], markets: Market[]): number {
  let p = 0;
  matrix.forEach((row, h) => row.forEach((cell, a) => { if (markets.every((m) => evaluateMarket(m, h, a))) p += cell; }));
  return p;
}

/**
 * Chance (0-1) that all selections from one match happen. It starts from the calibrated figure of the least likely one and
 * multiplies by how often the score table has the others happen alongside it, so it can never exceed any single figure.
 */
function sameMatch(legs: Leg[]): { p: number | null; impossible: boolean; halfTime?: boolean } {
  // The score table holds full-time scorelines, so it cannot say how a 1st-half or corners selection goes with the others.
  if (legs.some((l) => OUTSIDE_SCORE_MODEL.includes(l.market))) return { p: null, impossible: false, halfTime: true };
  const model = legs.find((l) => l.model)?.model;
  if (!model) return { p: null, impossible: false };
  const matrix = scoreMatrix(model.xg[0], model.xg[1], model.rho);
  const anchor = legs.reduce((a, b) => (b.probability < a.probability ? b : a));
  const all = jointRaw(matrix, legs.map((l) => l.market));
  if (all === 0) return { p: 0, impossible: true };
  const alone = jointRaw(matrix, [anchor.market]);
  return { p: Math.min((anchor.probability / 100) * (all / alone), anchor.probability / 100), impossible: false };
}

const round = (x: number, dp: number) => Math.round(x * 10 ** dp) / 10 ** dp;

export function quote(legs: Leg[], stake?: number | null): SlipQuote {
  const warnings: SlipQuote['warnings'] = [];
  const matches = new Map<string, Leg[]>();
  for (const l of legs) matches.set(l.matchId, [...(matches.get(l.matchId) ?? []), l]);

  let p: number | null = legs.length ? 1 : null;
  let correlated = false;
  for (const group of matches.values()) {
    const name = `${group[0].home} v ${group[0].away}`;
    if (group.length === 1) { if (p !== null) p *= group[0].probability / 100; continue; }
    correlated = true;
    const joint = sameMatch(group);
    const picks = group.map((l) => MARKET_LABELS[l.market]).join(', ');
    if (joint.impossible) warnings.push({ kind: 'contradiction', text: `${name}: ${picks} cannot all happen, so this slip cannot come in.` });
    else if (joint.halfTime) warnings.push({ kind: 'no_joint', text: `${name}: a 1st-half or corners selection and another from the same match depend on each other, and the score model covers full-time goals only, so no combined probability is shown.` });
    else if (joint.p === null) warnings.push({ kind: 'no_joint', text: `${name}: these selections depend on each other and there is no score table for this match, so no combined probability is shown.` });
    else warnings.push({ kind: 'correlated', text: `${name}: ${picks} depend on each other. Their joint chance is taken from the score model, not multiplied together.` });
    p = joint.p === null || p === null ? null : p * joint.p;
  }

  let odds: number | null = null;
  if (legs.length && !correlated) {
    if (legs.every((l) => l.odds)) odds = round(legs.reduce((x, l) => x * l.odds!, 1), 2);
    else warnings.push({ kind: 'no_odds', text: 'Some selections have no bookmaker price, so combined odds and returns are not shown.' });
  } else if (correlated) {
    warnings.push({ kind: 'no_odds', text: 'Bookmakers price selections from one match differently from separate matches, so combined odds are not shown.' });
  }

  if (p !== null && p > 0 && p < 0.2 && legs.length > 1) {
    warnings.push({ kind: 'long_shot', text: `All ${legs.length} selections have to happen. By these estimates that fails far more often than it works.` });
  }
  const payout = odds && stake ? round(stake * odds, 2) : null;
  return {
    combinedProbability: p === null ? null : p === 0 ? 0 : p < 0.001 ? 0.1 : round(p * 100, 1),
    combinedOdds: odds,
    returns: payout !== null ? { stake: stake!, payout, profit: round(payout - stake!, 2) } : null,
    warnings,
  };
}
