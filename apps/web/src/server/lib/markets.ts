export const MARKETS = [
  'home_win',
  'away_win',
  'draw',
  'home_or_draw',
  'away_or_draw',
  'home_or_away',
  'over_1_5',
  'over_2_5',
  'over_3_5',
  'under_2_5',
  'under_3_5',
  'btts_yes',
  'btts_no',
  'home_over_0_5',
  'home_over_1_5',
  'away_over_0_5',
  'away_over_1_5',
  'ht_over_0_5',
  'ht_over_1_5',
  'corners_over_7_5',
  'corners_over_8_5',
  'corners_over_9_5',
  'corners_over_10_5',
  'corners_over_11_5',
  'ht_corners_over_3_5',
  'ht_corners_over_4_5',
  'ht_corners_over_5_5',
] as const;
export type Market = (typeof MARKETS)[number];

export const MARKET_LABELS: Record<Market, string> = {
  home_win: 'Home Win',
  away_win: 'Away Win',
  draw: 'Draw',
  home_or_draw: 'Home or Draw (1X)',
  away_or_draw: 'Away or Draw (X2)',
  home_or_away: 'Home or Away (12)',
  over_1_5: 'Over 1.5 Goals',
  over_2_5: 'Over 2.5 Goals',
  over_3_5: 'Over 3.5 Goals',
  under_2_5: 'Under 2.5 Goals',
  under_3_5: 'Under 3.5 Goals',
  btts_yes: 'Both Teams To Score',
  btts_no: 'Both Teams Not To Score',
  home_over_0_5: 'Home Team Over 0.5 Goals',
  home_over_1_5: 'Home Team Over 1.5 Goals',
  away_over_0_5: 'Away Team Over 0.5 Goals',
  away_over_1_5: 'Away Team Over 1.5 Goals',
  ht_over_0_5: '1st Half Over 0.5 Goals',
  ht_over_1_5: '1st Half Over 1.5 Goals',
  corners_over_7_5: 'Corners Over 7.5',
  corners_over_8_5: 'Corners Over 8.5',
  corners_over_9_5: 'Corners Over 9.5',
  corners_over_10_5: 'Corners Over 10.5',
  corners_over_11_5: 'Corners Over 11.5',
  ht_corners_over_3_5: '1st Half Corners Over 3.5',
  ht_corners_over_4_5: '1st Half Corners Over 4.5',
  ht_corners_over_5_5: '1st Half Corners Over 5.5',
};

/** Markets decided by the score at half time, which the final score alone cannot settle. */
export const HALF_TIME_MARKETS: readonly Market[] = ['ht_over_0_5', 'ht_over_1_5'];

/** Corner markets: total corners in the match, both sides together. */
export type CornerMarket = Extract<Market, `corners_over_${string}`>;
/** 1st-half corner markets: corners in the first 45 minutes, both sides together. */
export type HalfCornerMarket = Extract<Market, `ht_corners_over_${string}`>;
export type GoalMarket = Exclude<Market, CornerMarket | HalfCornerMarket>;
export const CORNER_MARKETS: readonly CornerMarket[] = MARKETS.filter((m): m is CornerMarket => m.startsWith('corners_over_'));
/** `corners_over_9_5` -> 9.5; null for any other market. */
export function cornerLine(market: Market): number | null {
  const m = /^corners_over_(\d+)_5$/.exec(market);
  return m ? Number(m[1]) + 0.5 : null;
}

export const HALF_CORNER_MARKETS: readonly HalfCornerMarket[] = MARKETS.filter((m): m is HalfCornerMarket => m.startsWith('ht_corners_over_'));
/** `ht_corners_over_4_5` -> 4.5; null for any other market. */
export function halfCornerLine(market: Market): number | null {
  const m = /^ht_corners_over_(\d+)_5$/.exec(market);
  return m ? Number(m[1]) + 0.5 : null;
}

/** Markets the goals score table cannot judge together with others: it holds full-time scorelines, not halves or corners. */
export const OUTSIDE_SCORE_MODEL: readonly Market[] = [...HALF_TIME_MARKETS, ...CORNER_MARKETS, ...HALF_CORNER_MARKETS];

/**
 * Markets added after launch. Each is published only once the nightly training has learned its calibration from real results,
 * so a brand-new market never shows an uncalibrated percentage.
 */
export const CALIBRATION_REQUIRED: readonly Market[] = [
  'home_over_0_5', 'home_over_1_5', 'away_over_0_5', 'away_over_1_5', 'ht_over_0_5', 'ht_over_1_5', ...CORNER_MARKETS, ...HALF_CORNER_MARKETS,
];

export const SPORTS = ['football', 'basketball', 'tennis', 'baseball', 'cricket', 'mma'] as const;
export type Sport = (typeof SPORTS)[number];

/** Football has the full market list; every other sport is a straight winner pick. */
export function marketsForSport(sport: string): Market[] {
  return sport === 'football' ? [...MARKETS] : ['home_win', 'away_win'];
}

/** The score at half time, when it is known. */
export interface HalfTime { home: number | null | undefined; away: number | null | undefined }

/**
 * Did the selected market win for this final score? Returns null if it can't be settled: the score is missing, a half-time
 * market was asked without the half-time score, or a corners market without the match's total corners.
 */
export function evaluateMarket(
  market: Market,
  home: number | null | undefined,
  away: number | null | undefined,
  halfTime?: HalfTime | null,
  corners?: number | null,
  halfCorners?: number | null,
): boolean | null {
  if (home == null || away == null) return null;
  const total = home + away;
  const line = cornerLine(market);
  if (line !== null) return corners == null ? null : corners > line;
  const halfLine = halfCornerLine(market);
  if (halfLine !== null) return halfCorners == null ? null : halfCorners > halfLine;
  switch (market) {
    case 'home_win':
      return home > away;
    case 'away_win':
      return away > home;
    case 'draw':
      return home === away;
    case 'home_or_draw':
      return home >= away;
    case 'away_or_draw':
      return away >= home;
    case 'home_or_away':
      return home !== away;
    case 'over_1_5':
      return total >= 2;
    case 'over_2_5':
      return total >= 3;
    case 'over_3_5':
      return total >= 4;
    case 'under_2_5':
      return total <= 2;
    case 'under_3_5':
      return total <= 3;
    case 'btts_yes':
      return home > 0 && away > 0;
    case 'btts_no':
      return home === 0 || away === 0;
    case 'home_over_0_5':
      return home >= 1;
    case 'home_over_1_5':
      return home >= 2;
    case 'away_over_0_5':
      return away >= 1;
    case 'away_over_1_5':
      return away >= 2;
    case 'ht_over_0_5':
    case 'ht_over_1_5': {
      if (halfTime?.home == null || halfTime?.away == null) return null;
      return halfTime.home + halfTime.away >= (market === 'ht_over_0_5' ? 1 : 2);
    }
    default:
      return null;
  }
}

/** What a match row holds that can settle a market (the snake_case column names, so a database row can be passed as it is). */
export interface MatchFacts {
  home_score: number | null | undefined; away_score: number | null | undefined;
  ht_home_score?: number | null; ht_away_score?: number | null;
  corners_home?: number | null; corners_away?: number | null;
  corners_ht_home?: number | null; corners_ht_away?: number | null;
}

const sumOrNull = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null ? null : a + b);

/** `evaluateMarket` for a match row: its final score, half-time score and corners, whichever the market needs. */
export function evaluateRow(market: Market, m: MatchFacts): boolean | null {
  return evaluateMarket(market, m.home_score, m.away_score, { home: m.ht_home_score, away: m.ht_away_score },
    sumOrNull(m.corners_home, m.corners_away), sumOrNull(m.corners_ht_home, m.corners_ht_away));
}
