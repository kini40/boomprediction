import { tau } from './dixonColes';
import { CORNER_MARKETS, HALF_CORNER_MARKETS, cornerLine, halfCornerLine, type CornerMarket, type GoalMarket, type HalfCornerMarket, type Market } from './markets';

export const MAX_GOALS = 10;

/** Share of a side's goals scored before half time (about 44% across football). Training replaces this with what the data shows. */
export interface HalfTimeShare { home: number; away: number }
export const DEFAULT_HT_SHARE: HalfTimeShare = { home: 0.44, away: 0.44 };

/**
 * Probability of every scoreline up to 10-10 from a Poisson goals model with the Dixon-Coles low-score correction
 * (`rho`, 0 = plain independent Poisson). `matrix[home][away]`; the cells add up to 1.
 */
export function scoreMatrix(homeXg: number, awayXg: number, rho = 0): number[][] {
  const pois = (lambda: number) => {
    const out: number[] = [];
    let p = Math.exp(-lambda);
    out.push(p);
    for (let k = 1; k <= MAX_GOALS; k++) {
      p = (p * lambda) / k;
      out.push(p);
    }
    return out;
  };
  const h = pois(homeXg);
  const a = pois(awayXg);
  const matrix = h.map((ph, i) => a.map((pa, j) => ph * pa * tau(i, j, homeXg, awayXg, rho)));
  const mass = matrix.reduce((s, row) => s + row.reduce((t, p) => t + p, 0), 0);
  return matrix.map((row) => row.map((p) => p / mass));
}

/**
 * Football market probabilities from the scoreline matrix. Inputs are the expected goals for each side. Output is
 * whole-number percentages.
 *
 * This is the model that seeds the "available markets" for a match. Editors can still
 * override the selected tip / confidence from the admin panel.
 */
export function footballMarketConfidence(homeXg: number, awayXg: number, rho = 0, htShare: HalfTimeShare = DEFAULT_HT_SHARE): Record<GoalMarket, number> {
  let home = 0, draw = 0, away = 0;
  let o15 = 0, o25 = 0, o35 = 0, btts = 0;
  let h1 = 0, h2 = 0, a1 = 0, a2 = 0; // a side scores at least one / at least two
  scoreMatrix(homeXg, awayXg, rho).forEach((row, i) => row.forEach((p, j) => {
    if (i > j) home += p; else if (i === j) draw += p; else away += p;
    if (i >= 1) h1 += p;
    if (i >= 2) h2 += p;
    if (j >= 1) a1 += p;
    if (j >= 2) a2 += p;
    const t = i + j;
    if (t >= 2) o15 += p;
    if (t >= 3) o25 += p;
    if (t >= 4) o35 += p;
    if (i > 0 && j > 0) btts += p;
  }));
  const pct = (x: number) => Math.min(99, Math.max(1, Math.round(x * 100)));
  // First half: goals before the break follow a Poisson law whose mean is each side's share of its expected goals.
  const lambda = homeXg * htShare.home + awayXg * htShare.away;
  const none = Math.exp(-lambda);
  return {
    home_win: pct(home),
    away_win: pct(away),
    draw: pct(draw),
    home_or_draw: pct(home + draw),
    away_or_draw: pct(away + draw),
    home_or_away: pct(home + away),
    over_1_5: pct(o15),
    over_2_5: pct(o25),
    over_3_5: pct(o35),
    under_2_5: pct(1 - o25),
    under_3_5: pct(1 - o35),
    btts_yes: pct(btts),
    btts_no: pct(1 - btts),
    home_over_0_5: pct(h1),
    home_over_1_5: pct(h2),
    away_over_0_5: pct(a1),
    away_over_1_5: pct(a2),
    ht_over_0_5: pct(1 - none),
    ht_over_1_5: pct(1 - none * (1 + lambda)),
  };
}

/** Two-way sports (basketball, tennis, ...): logistic on a rating difference. */
export function twoWayConfidence(ratingDiff: number): Record<'home_win' | 'away_win', number> {
  const p = 1 / (1 + Math.exp(-ratingDiff));
  const home = Math.min(99, Math.max(1, Math.round(p * 100)));
  return { home_win: home, away_win: 100 - home };
}

/**
 * The selected tip is the highest-confidence market after a small penalty on low-information
 * markets (e.g. "Over 1.5" is almost always likely, so it only wins when it is far ahead).
 */
const PENALTY: Partial<Record<Market, number>> = {
  over_1_5: 12, home_or_away: 15, home_or_draw: 6, away_or_draw: 6, btts_no: 4, under_2_5: 3,
};
export function pickSelectedMarket(conf: Partial<Record<Market, number>>): Market {
  const entries = Object.entries(conf) as [Market, number][];
  entries.sort((x, y) => y[1] - (PENALTY[y[0]] ?? 0) - (x[1] - (PENALTY[x[0]] ?? 0)));
  return entries[0][0];
}

/** Spread of corner totals when nothing has been learned yet: moderately wider than a Poisson count. */
export const DEFAULT_CORNER_DISPERSION = 25;

/**
 * P(total >= n) for a count with the given mean and a negative-binomial spread: variance = mean + mean^2 / dispersion.
 * A large dispersion is a Poisson count. Corners vary more than Poisson allows, so using it would make every line too sure.
 */
export function negativeBinomialAtLeast(mean: number, dispersion: number, n: number): number {
  if (n <= 0) return 1;
  const k = Math.max(0.5, dispersion);
  const q = mean / (k + mean); // chance of "one more" at each step
  let pmf = Math.pow(1 - q, k), below = 0;
  for (let y = 0; y < n; y++) {
    below += pmf;
    pmf *= ((y + k) / (y + 1)) * q;
  }
  return Math.min(1, Math.max(0, 1 - below));
}

/** Chance (percent) of each corner line being beaten, from the two sides' expected corners. */
export function cornerConfidence(homeCorners: number, awayCorners: number, dispersion = DEFAULT_CORNER_DISPERSION): Record<CornerMarket, number> {
  const mean = homeCorners + awayCorners;
  const out = {} as Record<CornerMarket, number>;
  for (const m of CORNER_MARKETS) {
    const p = negativeBinomialAtLeast(mean, dispersion, Math.floor(cornerLine(m)!) + 1);
    out[m] = Math.min(99, Math.max(1, Math.round(p * 100)));
  }
  return out;
}

/**
 * The spread of corner totals, from predictions and what happened: variance = mean + mean^2 / dispersion, solved over all matches
 * (method of moments). Returns the Poisson limit when the totals vary no more than their means say.
 */
export function estimateCornerDispersion(samples: { mean: number; total: number }[]): number {
  let squares = 0, excess = 0;
  for (const s of samples) { squares += s.mean * s.mean; excess += (s.total - s.mean) ** 2 - s.mean; }
  return excess > 0 ? Math.min(500, Math.max(5, squares / excess)) : 500;
}

/** Share of a side's corners won in the first half (about 46% across football); training replaces this with what the data shows. */
export const DEFAULT_HT_CORNER_SHARE: HalfTimeShare = { home: 0.46, away: 0.46 };

/** Chance (percent) of each 1st-half corner line being beaten: the sides' expected corners, scaled to the first half. */
export function halfCornerConfidence(
  homeCorners: number, awayCorners: number, share: HalfTimeShare = DEFAULT_HT_CORNER_SHARE, dispersion = DEFAULT_CORNER_DISPERSION,
): Record<HalfCornerMarket, number> {
  const mean = homeCorners * share.home + awayCorners * share.away;
  const out = {} as Record<HalfCornerMarket, number>;
  for (const m of HALF_CORNER_MARKETS) {
    const p = negativeBinomialAtLeast(mean, dispersion, Math.floor(halfCornerLine(m)!) + 1);
    out[m] = Math.min(99, Math.max(1, Math.round(p * 100)));
  }
  return out;
}
