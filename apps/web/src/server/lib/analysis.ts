import type { Market } from './markets';

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

const PRIOR_GOALS = 1.3; // typical goals per team per game
const PRIOR_WEIGHT = 5; // pseudo-games of average form mixed into every team
const HOME_EDGE = 1.1, AWAY_EDGE = 0.92; // used when the averages are not already split by venue
const clamp = (x: number) => Math.min(3.5, Math.max(0.4, x));
const shrink = (v: number, n: number) => (v * n + PRIOR_GOALS * PRIOR_WEIGHT) / (n + PRIOR_WEIGHT);

/** Tier 1: venue-specific form (home team at home, away team away). Needs 4+ games of each. */
function venueXg(h: any, a: any): [number, number] | null {
  const hp = num(h?.league?.fixtures?.played?.home), ap = num(a?.league?.fixtures?.played?.away);
  const hf = num(h?.league?.goals?.for?.average?.home), ha = num(h?.league?.goals?.against?.average?.home);
  const af = num(a?.league?.goals?.for?.average?.away), aa = num(a?.league?.goals?.against?.average?.away);
  if (hp == null || ap == null || hf == null || ha == null || af == null || aa == null || hp < 4 || ap < 4) return null;
  return [clamp((shrink(hf, hp) + shrink(aa, ap)) / 2), clamp((shrink(af, ap) + shrink(ha, hp)) / 2)];
}

/** Tier 2 (early season): whole-season averages in the competition, with a generic home edge. Needs 6+ games. */
function seasonXg(h: any, a: any): [number, number] | null {
  const hp = num(h?.league?.fixtures?.played?.total), ap = num(a?.league?.fixtures?.played?.total);
  const hf = num(h?.league?.goals?.for?.average?.total), ha = num(h?.league?.goals?.against?.average?.total);
  const af = num(a?.league?.goals?.for?.average?.total), aa = num(a?.league?.goals?.against?.average?.total);
  if (hp == null || ap == null || hf == null || ha == null || af == null || aa == null || hp < 6 || ap < 6) return null;
  return [clamp(HOME_EDGE * (shrink(hf, hp) + shrink(aa, ap)) / 2), clamp(AWAY_EDGE * (shrink(af, ap) + shrink(ha, hp)) / 2)];
}

/** Tier 3 (cups, internationals, new teams): last five games in any competition. Needs 3+ games each. */
function recentXg(h: any, a: any): [number, number] | null {
  const hp = num(h?.last_5?.played), ap = num(a?.last_5?.played);
  const hf = num(h?.last_5?.goals?.for?.average), ha = num(h?.last_5?.goals?.against?.average);
  const af = num(a?.last_5?.goals?.for?.average), aa = num(a?.last_5?.goals?.against?.average);
  if (hp == null || ap == null || hf == null || ha == null || af == null || aa == null || hp < 3 || ap < 3) return null;
  return [clamp(HOME_EDGE * (shrink(hf, hp) + shrink(aa, ap)) / 2), clamp(AWAY_EDGE * (shrink(af, ap) + shrink(ha, hp)) / 2)];
}

/**
 * Expected goals for both sides from the provider's team form blocks ({ league, last_5 }), using the best data
 * available. Every tier shrinks small samples toward an average team, so a 3-game hot streak can't produce a 95% tip.
 * Returns null when there is no usable data at all.
 */
export function xgFromProviderStats(home: any, away: any): [number, number] | null {
  return venueXg(home, away) ?? seasonXg(home, away) ?? recentXg(home, away);
}

/**
 * Rough long-run frequency of each market across football. A 85% "over 1.5 goals" is barely above its ~76% base rate,
 * while a 70% home win is far above its ~44% one, so tips are judged by how far they beat the base rate.
 */
export const MARKET_BASE_RATE: Record<Market, number> = {
  home_win: 44, draw: 26, away_win: 30,
  home_or_draw: 70, away_or_draw: 56, home_or_away: 74,
  over_1_5: 76, over_2_5: 53, over_3_5: 28, under_2_5: 47, under_3_5: 72,
  btts_yes: 52, btts_no: 48,
  // Starting guesses until the nightly training measures them: a home side scores in about three games in four, and first-half goals are scarcer.
  home_over_0_5: 76, home_over_1_5: 43, away_over_0_5: 68, away_over_1_5: 32,
  ht_over_0_5: 68, ht_over_1_5: 32,
  // Rough shares of matches with more corners than the line, before the nightly training measures them.
  corners_over_7_5: 75, corners_over_8_5: 65, corners_over_9_5: 53, corners_over_10_5: 41, corners_over_11_5: 30,
  ht_corners_over_3_5: 66, ht_corners_over_4_5: 47, ht_corners_over_5_5: 30,
};

/** Every predicted match gets exactly one tip; `score` is how much of the headroom above the market's usual frequency it covers. */
export interface Tip { market: Market; score: number }

/**
 * Picks the market to publish from calibrated confidences (percent).
 *
 * A market's merit is its skill score: how much of the gap between its usual frequency and certainty the model closes,
 * (confidence - base) / (100 - base). Measuring it this way lets safe markets with a high base rate (over 1.5, under
 * 3.5, double chance) compete fairly with riskier ones (win, over 3.5) instead of one family always winning.
 * `usage` is each market's share of tips already chosen in this batch; a market over its fair share is penalised, which
 * keeps the published mix varied. The draw is never published as a tip.
 */
export function chooseTip(
  conf: Partial<Record<Market, number>>,
  base: Record<Market, number>,
  minConfidence: number,
  usage: Partial<Record<Market, number>> = {},
  handicap: Partial<Record<Market, number>> = TIP_HANDICAP,
): Tip | null {
  const entries = (Object.entries(conf) as [Market, number][]).filter(([m]) => m !== 'draw');
  if (!entries.length) return null;
  const skill = (m: Market, c: number) => ((c - base[m]) / Math.max(1, 100 - base[m])) * 100;
  const fair = 1 / entries.length;
  const adjusted = (m: Market, c: number) => skill(m, c) - USAGE_PENALTY * Math.max(0, (usage[m] ?? 0) - fair) - (handicap[m] ?? 0);
  const eligible = entries.filter(([, c]) => c >= minConfidence);
  const pool = eligible.length ? eligible : [entries.reduce((a, b) => (b[1] > a[1] ? b : a))];
  const [market, c] = pool.reduce((a, b) => (adjusted(b[0], b[1]) > adjusted(a[0], a[1]) ? b : a));
  return { market, score: Math.round(skill(market, c) * 10) / 10 };
}

/**
 * Skill points taken off a market when tips are chosen, so it is picked less often. A market's confidence is still shown as it is.
 * Set from results: a market that keeps winning less often than its confidence says is held back until it earns its place.
 *
 * Under 3.5 goals: over 30 days its tips won about 72% against the 78% they claimed, and it was 16% of all tips. Replayed on those
 * 1,151 matches, 10 points cut its share to 11% while the overall win rate stayed at 70.5% (70.8% before); 20 points or more
 * started to cost accuracy (69.9%), because the tips it gives way to are no better.
 */
export const TIP_HANDICAP: Partial<Record<Market, number>> = { under_3_5: 10 };

/** Points of skill score lost per unit of share above a market's fair share of the day's tips. */
export const USAGE_PENALTY = 150;
