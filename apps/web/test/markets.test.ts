import { describe, expect, it } from 'vitest';
import { CALIBRATION_REQUIRED, HALF_TIME_MARKETS, MARKET_LABELS, MARKETS, evaluateMarket } from '../src/server/lib/markets';
import { footballMarketConfidence } from '../src/server/lib/predictor';
import { MARKET_BASE_RATE } from '../src/server/lib/analysis';
import { summariseOdds } from '../src/server/lib/odds';
import { quote, type Leg } from '../src/server/lib/slip';
import { CORNER_MARKETS, HALF_CORNER_MARKETS, cornerLine, evaluateRow, halfCornerLine } from '../src/server/lib/markets';
import { cornerConfidence, estimateCornerDispersion, halfCornerConfidence, negativeBinomialAtLeast } from '../src/server/lib/predictor';
import { expectedGoals } from '../src/server/lib/ratings';
import { cornersOf, halfCornersOf } from '../src/server/services/corners';

describe('team goals and half-time goals', () => {
  it('has a label and a fallback frequency for every market', () => {
    for (const m of MARKETS) {
      expect(MARKET_LABELS[m]).toBeTruthy();
      expect(MARKET_BASE_RATE[m]).toBeGreaterThan(0);
    }
    for (const m of [...CALIBRATION_REQUIRED, ...HALF_TIME_MARKETS]) expect(MARKETS).toContain(m);
  });

  it("settles a side's goals from the final score alone", () => {
    expect(evaluateMarket('home_over_0_5', 1, 0)).toBe(true);
    expect(evaluateMarket('home_over_0_5', 0, 3)).toBe(false);
    expect(evaluateMarket('home_over_1_5', 1, 4)).toBe(false);
    expect(evaluateMarket('home_over_1_5', 2, 0)).toBe(true);
    expect(evaluateMarket('away_over_0_5', 3, 0)).toBe(false);
    expect(evaluateMarket('away_over_0_5', 0, 1)).toBe(true);
    expect(evaluateMarket('away_over_1_5', 0, 2)).toBe(true);
    expect(evaluateMarket('away_over_1_5', 0, 1)).toBe(false);
    expect(evaluateMarket('home_over_1_5', null, null)).toBeNull();
  });

  it('settles first-half goals from the half-time score, and not at all without it', () => {
    expect(evaluateMarket('ht_over_0_5', 3, 2, { home: 0, away: 0 })).toBe(false); // five goals, none before the break
    expect(evaluateMarket('ht_over_0_5', 1, 0, { home: 1, away: 0 })).toBe(true);
    expect(evaluateMarket('ht_over_1_5', 2, 0, { home: 1, away: 0 })).toBe(false);
    expect(evaluateMarket('ht_over_1_5', 2, 2, { home: 1, away: 1 })).toBe(true);
    expect(evaluateMarket('ht_over_0_5', 2, 2)).toBeNull();
    expect(evaluateMarket('ht_over_0_5', 2, 2, { home: null, away: 1 })).toBeNull();
    expect(evaluateMarket('over_2_5', 2, 2)).toBe(true); // markets that do not need it are unaffected
  });
});

describe('probabilities of the new markets', () => {
  const c = footballMarketConfidence(1.8, 0.9, 0);

  it("follow the side's expected goals", () => {
    // Poisson: P(home >= 1) = 1 - e^-1.8 = 83.5%; P(home >= 2) = 1 - e^-1.8 (1 + 1.8) = 53.1%
    expect(c.home_over_0_5).toBe(83);
    expect(c.home_over_1_5).toBe(54);
    expect(c.away_over_0_5).toBe(59);
    expect(c.away_over_1_5).toBe(23);
    expect(c.home_over_1_5).toBeLessThan(c.home_over_0_5);
    expect(c.home_over_0_5).toBeGreaterThan(c.away_over_0_5);
  });

  it('count first-half goals from the share of goals scored before the break', () => {
    // 2.7 expected goals x 0.44 = 1.188 in the first half: P(>=1) = 69.5%, P(>=2) = 33.3%
    expect(c.ht_over_0_5).toBe(70);
    expect(c.ht_over_1_5).toBe(33);
    const later = footballMarketConfidence(1.8, 0.9, 0, { home: 0.3, away: 0.3 });
    expect(later.ht_over_0_5).toBeLessThan(c.ht_over_0_5);
    expect(footballMarketConfidence(1.8, 0.9, 0.05).home_over_0_5).toBeGreaterThan(0);
  });

  it('leave the existing markets as they were', () => {
    expect(c.over_2_5 + c.under_2_5).toBeGreaterThanOrEqual(99);
    expect(c.home_win + c.draw + c.away_win).toBeGreaterThanOrEqual(99);
  });
});

describe('bookmaker prices of the new markets', () => {
  const bet = (id: number, values: Record<string, string>) => ({ id, name: 'x', values: Object.entries(values).map(([value, odd]) => ({ value, odd })) });
  const o = summariseOdds([{ id: 1, name: 'A', bets: [
    bet(6, { 'Over 0.5': '1.40', 'Under 0.5': '2.80', 'Over 1.5': '3.00', 'Under 1.5': '1.36' }),
    bet(16, { 'Over 0.5': '1.30', 'Under 0.5': '3.40', 'Over 1.5': '2.20', 'Under 1.5': '1.65' }),
    bet(17, { 'Over 0.5': '1.70', 'Under 0.5': '2.10', 'Over 1.5': '4.00', 'Under 1.5': '1.22' }),
  ] }]);

  it('prices each over line against the same line of its under, and drops the margin', () => {
    expect(o.ht_over_0_5!.best).toBe(1.4);
    expect(o.ht_over_0_5!.implied).toBeCloseTo(66.7, 0);  // (1/1.4) / (1/1.4 + 1/2.8)
    expect(o.home_over_1_5!.best).toBe(2.2);
    expect(o.home_over_1_5!.implied).toBeCloseTo(100 * (1 / 2.2) / (1 / 2.2 + 1 / 1.65), 1);
    expect(o.away_over_0_5!.best).toBe(1.7);
    expect(o.away_over_1_5!.best).toBe(4);
    expect(o.ht_over_1_5).toBeDefined();
    expect(o.home_over_0_5).toBeDefined();
  });

  it('keeps full-time totals and first-half totals apart', () => {
    expect(o.over_2_5).toBeUndefined();
    expect(o.over_1_5).toBeUndefined();
  });

  it('does not price a line that comes without its under', () => {
    const lone = summariseOdds([{ id: 1, name: 'A', bets: [bet(6, { 'Over 0.5': '1.40' })] }]);
    expect(lone.ht_over_0_5).toBeUndefined();
  });
});

describe('slips with first-half selections', () => {
  const leg = (matchId: string, market: Leg['market'], probability: number): Leg =>
    ({ matchId, market, probability, odds: 2, home: 'H', away: 'A', model: { xg: [1.6, 1.1], rho: -0.03 } });

  it('multiplies a first-half selection with others from different matches', () => {
    const q = quote([leg('1', 'ht_over_0_5', 70), leg('2', 'home_over_0_5', 80)], 10);
    expect(q.combinedProbability).toBe(56);
  });

  it('gives no combined probability for a first-half selection and another from the same match, and says why', () => {
    const q = quote([leg('1', 'ht_over_0_5', 70), leg('1', 'home_win', 60)], 10);
    expect(q.warnings.some((w) => w.kind === 'no_joint' && /1st-half/.test(w.text))).toBe(true);
    expect(q.combinedProbability).toBeNull();
  });
});

describe('corners', () => {
  it('has five lines, each with a label and a fallback frequency', () => {
    expect(CORNER_MARKETS.map(cornerLine)).toEqual([7.5, 8.5, 9.5, 10.5, 11.5]);
    expect(cornerLine('home_win')).toBeNull();
    for (const m of CORNER_MARKETS) { expect(MARKET_LABELS[m]).toMatch(/^Corners Over/); expect(MARKET_BASE_RATE[m]).toBeGreaterThan(0); }
    expect(MARKET_BASE_RATE.corners_over_7_5).toBeGreaterThan(MARKET_BASE_RATE.corners_over_11_5);
  });

  it('settles from the total corners, and not at all without them', () => {
    expect(evaluateMarket('corners_over_9_5', 1, 0, null, 10)).toBe(true);
    expect(evaluateMarket('corners_over_9_5', 1, 0, null, 9)).toBe(false);
    expect(evaluateMarket('corners_over_10_5', 1, 0, null, 10)).toBe(false);   // 10 is not over 10.5
    expect(evaluateMarket('corners_over_7_5', 0, 0, null, 0)).toBe(false);
    expect(evaluateMarket('corners_over_9_5', 1, 0)).toBeNull();
    expect(evaluateMarket('corners_over_9_5', 1, 0, null, null)).toBeNull();
    expect(evaluateMarket('over_1_5', 1, 1, null, 3)).toBe(true);              // goal markets ignore corners
  });

  it('counts a negative binomial like Poisson when the spread is large, and wider when it is small', () => {
    // Poisson(10): P(X >= 10) = 54.2%, P(X >= 14) = 13.6% (checked against the exact sum)
    expect(negativeBinomialAtLeast(10, 100_000, 10)).toBeCloseTo(0.542, 2);
    expect(negativeBinomialAtLeast(10, 100_000, 14)).toBeCloseTo(0.1355, 3);
    // the same mean with a wider spread makes both tails fatter
    expect(negativeBinomialAtLeast(10, 8, 14)).toBeGreaterThan(negativeBinomialAtLeast(10, 100_000, 14));
    expect(negativeBinomialAtLeast(10, 8, 4)).toBeLessThan(negativeBinomialAtLeast(10, 100_000, 4));
    expect(negativeBinomialAtLeast(10, 25, 0)).toBe(1);
    expect(negativeBinomialAtLeast(10, 25, 1000)).toBeLessThan(0.0001);
  });

  it('gives falling probabilities for higher lines, and more for a higher expected count', () => {
    const c = cornerConfidence(5.5, 4.5, 25);
    const p = CORNER_MARKETS.map((m) => c[m]);
    expect([...p].sort((a, b) => b - a)).toEqual(p);
    expect(c.corners_over_9_5).toBeGreaterThan(45);
    expect(c.corners_over_9_5).toBeLessThan(65);
    expect(cornerConfidence(7, 6, 25).corners_over_9_5).toBeGreaterThan(c.corners_over_9_5);
  });

  it('measures the spread from results', () => {
    // Totals that wander exactly as far as Poisson says (variance = mean) are Poisson: the largest dispersion.
    const calm = Array.from({ length: 200 }, (_, i) => ({ mean: 10, total: 10 + (i % 2 ? 3 : -3) }));   // variance 9 < 10
    expect(estimateCornerDispersion(calm)).toBe(500);
    // Totals that wander twice as far as Poisson says (variance 20): dispersion = mean^2 / (variance - mean) = 10
    const wide = Array.from({ length: 200 }, (_, i) => ({ mean: 10, total: 10 + (i % 2 ? Math.sqrt(20) : -Math.sqrt(20)) }));
    expect(estimateCornerDispersion(wide)).toBeCloseTo(10, 0);
  });

  it('expected corners get their own limits', () => {
    const team = { r: { att: 1.4, def: 1.3, games: 30 }, mu: 5.2, hfa: 1.1 };
    expect(expectedGoals(team, team)[0]).toBeLessThanOrEqual(4);              // the goals limit would cap corners at 4
    expect(expectedGoals(team, team, [1, 12])[0]).toBeGreaterThan(5);
  });

  it('reads corners from a provider fixture, per side, and returns nothing when a side has none', () => {
    const fx = (home: unknown, away: unknown) => ({
      teams: { home: { id: 1 }, away: { id: 2 } },
      statistics: [
        { team: { id: 2 }, statistics: [{ type: 'Corner Kicks', value: away }] },   // the provider may list the away side first
        { team: { id: 1 }, statistics: [{ type: 'Corner Kicks', value: home }, { type: 'Fouls', value: 12 }] },
      ],
    });
    expect(cornersOf(fx(7, 3))).toEqual([7, 3]);
    expect(cornersOf(fx('6', 0))).toEqual([6, 0]);
    expect(cornersOf(fx(null, 3))).toBeNull();
    expect(cornersOf(fx(7, undefined))).toBeNull();
    expect(cornersOf({ teams: { home: { id: 1 }, away: { id: 2 } }, statistics: [] })).toBeNull();
    expect(cornersOf({ teams: { home: { id: 1 }, away: { id: 2 } } })).toBeNull();
  });

  it('prices the corner lines from the provider odds, each against its own under', () => {
    const o = summariseOdds([{ id: 1, name: 'A', bets: [{ id: 45, name: 'Corners Over Under', values: [
      { value: 'Over 8.5', odd: '1.50' }, { value: 'Under 8.5', odd: '2.60' },
      { value: 'Over 9.5', odd: '1.95' }, { value: 'Under 9.5', odd: '1.85' },
      { value: 'Over 12.5', odd: '5.00' }, { value: 'Under 12.5', odd: '1.15' },       // a line we do not publish
    ] }] }]);
    expect(o.corners_over_9_5!.best).toBe(1.95);
    expect(o.corners_over_9_5!.implied).toBeCloseTo(100 * (1 / 1.95) / (1 / 1.95 + 1 / 1.85), 1);
    expect(o.corners_over_8_5!.implied).toBeGreaterThan(o.corners_over_9_5!.implied);
    expect(Object.keys(o).filter((k) => k.startsWith('corners'))).toEqual(['corners_over_8_5', 'corners_over_9_5']);
    expect(o.over_2_5).toBeUndefined();                                              // not mistaken for a goals total
  });

  it('gives no combined probability for a corners selection with another from the same match', () => {
    const leg = (market: Leg['market'], probability: number): Leg =>
      ({ matchId: '1', market, probability, odds: 2, home: 'H', away: 'A', model: { xg: [1.6, 1.1], rho: -0.03 } });
    const q = quote([leg('corners_over_9_5', 55), leg('over_2_5', 60)], 10);
    expect(q.combinedProbability).toBeNull();
    expect(q.warnings.some((w) => w.kind === 'no_joint' && /corners/.test(w.text))).toBe(true);
  });
});

describe('1st-half corners', () => {
  it('has three lines with labels and fallback frequencies', () => {
    expect(HALF_CORNER_MARKETS.map(halfCornerLine)).toEqual([3.5, 4.5, 5.5]);
    expect(halfCornerLine('corners_over_9_5')).toBeNull();
    expect(cornerLine('ht_corners_over_4_5')).toBeNull();                       // not mistaken for a full-match line
    for (const m of HALF_CORNER_MARKETS) { expect(MARKET_LABELS[m]).toMatch(/^1st Half Corners Over/); expect(MARKET_BASE_RATE[m]).toBeGreaterThan(0); }
    for (const m of HALF_CORNER_MARKETS) expect(CALIBRATION_REQUIRED).toContain(m);
  });

  it('settles from the first-half corners only', () => {
    expect(evaluateMarket('ht_corners_over_4_5', 1, 0, null, 12, 5)).toBe(true);
    expect(evaluateMarket('ht_corners_over_4_5', 1, 0, null, 12, 4)).toBe(false);
    expect(evaluateMarket('ht_corners_over_5_5', 1, 0, null, 12, 5)).toBe(false);     // 5 is not over 5.5
    expect(evaluateMarket('ht_corners_over_4_5', 1, 0, null, 12)).toBeNull();           // full-match corners do not settle it
    expect(evaluateMarket('corners_over_9_5', 1, 0, null, null, 7)).toBeNull();         // nor do first-half ones settle a full-match line
  });

  it('settles a match row with whichever figures its market needs', () => {
    const row = { home_score: 2, away_score: 1, ht_home_score: 1, ht_away_score: 0, corners_home: 6, corners_away: 4, corners_ht_home: 3, corners_ht_away: 2 };
    expect(evaluateRow('home_over_1_5', row)).toBe(true);
    expect(evaluateRow('ht_over_0_5', row)).toBe(true);
    expect(evaluateRow('corners_over_9_5', row)).toBe(true);
    expect(evaluateRow('ht_corners_over_4_5', row)).toBe(true);
    expect(evaluateRow('ht_corners_over_5_5', row)).toBe(false);
    const bare = { home_score: 2, away_score: 1 };
    expect(evaluateRow('home_win', bare)).toBe(true);
    expect(evaluateRow('ht_corners_over_4_5', bare)).toBeNull();
    expect(evaluateRow('corners_over_9_5', { ...row, corners_away: null })).toBeNull();
  });

  it('expects about half of the full-match corners before the break, and rises with the expectation', () => {
    const c = halfCornerConfidence(5.5, 4.5);           // 10 corners x 46% = 4.6 expected in the first half
    expect(c.ht_corners_over_3_5).toBeGreaterThan(c.ht_corners_over_4_5);
    expect(c.ht_corners_over_4_5).toBeGreaterThan(c.ht_corners_over_5_5);
    expect(c.ht_corners_over_4_5).toBeGreaterThan(40);
    expect(c.ht_corners_over_4_5).toBeLessThan(60);
    expect(halfCornerConfidence(7, 6).ht_corners_over_4_5).toBeGreaterThan(c.ht_corners_over_4_5);
    // a smaller first-half share lowers every line
    expect(halfCornerConfidence(5.5, 4.5, { home: 0.35, away: 0.35 }).ht_corners_over_4_5).toBeLessThan(c.ht_corners_over_4_5);
    // more first-half corners than the full match would have is not something the model can say
    expect(halfCornerConfidence(5.5, 4.5).ht_corners_over_5_5).toBeLessThan(cornerConfidence(5.5, 4.5).corners_over_7_5);
  });

  it('reads first-half corners from a half-statistics answer, per side', () => {
    const answer = (home: unknown, away: unknown) => [
      { team: { id: 2 }, statistics: [], statistics_1h: [{ type: 'Corner Kicks', value: away }] },     // the away side may come first
      { team: { id: 1 }, statistics: [], statistics_1h: [{ type: 'Fouls', value: 9 }, { type: 'Corner Kicks', value: home }] },
    ];
    expect(halfCornersOf(answer(3, 2), 1, 2)).toEqual([3, 2]);
    expect(halfCornersOf(answer('4', 0), 1, 2)).toEqual([4, 0]);
    expect(halfCornersOf(answer(null, 2), 1, 2)).toBeNull();
    expect(halfCornersOf(answer(3, undefined), 1, 2)).toBeNull();
    expect(halfCornersOf([], 1, 2)).toBeNull();
    expect(halfCornersOf(undefined, 1, 2)).toBeNull();
    // the full-match figures are not mistaken for the first half
    expect(halfCornersOf([{ team: { id: 1 }, statistics: [{ type: 'Corner Kicks', value: 8 }] }, { team: { id: 2 }, statistics: [{ type: 'Corner Kicks', value: 5 }] }], 1, 2)).toBeNull();
  });

  it("prices the lines from the provider's first-half corner market, ignoring whole-number lines and exact totals", () => {
    const o = summariseOdds([{ id: 1, name: 'A', bets: [{ id: 77, name: 'Total Corners (1st Half)', values: [
      { value: 'Exactly 5', odd: '5.50' }, { value: 'Over 5', odd: '2.62' }, { value: 'Under 5', odd: '1.91' },
      { value: 'Over 4.5', odd: '1.88' }, { value: 'Under 4.5', odd: '1.92' },
      { value: 'Over 3.5', odd: '1.30' }, { value: 'Under 3.5', odd: '3.40' },
    ] }] }]);
    expect(o.ht_corners_over_4_5!.best).toBe(1.88);
    expect(o.ht_corners_over_4_5!.implied).toBeCloseTo(100 * (1 / 1.88) / (1 / 1.88 + 1 / 1.92), 1);
    expect(o.ht_corners_over_3_5!.implied).toBeGreaterThan(o.ht_corners_over_4_5!.implied);
    expect(Object.keys(o).filter((k) => k.includes('corners')).sort()).toEqual(['ht_corners_over_3_5', 'ht_corners_over_4_5']);
    expect(o.corners_over_9_5).toBeUndefined();
  });

  it('gives no combined probability for a first-half corners pick with another from the same match', () => {
    const leg = (market: Leg['market'], probability: number): Leg =>
      ({ matchId: '1', market, probability, odds: 2, home: 'H', away: 'A', model: { xg: [1.6, 1.1], rho: -0.03 } });
    expect(quote([leg('ht_corners_over_4_5', 50), leg('home_win', 60)], 10).combinedProbability).toBeNull();
    expect(quote([leg('ht_corners_over_4_5', 50), leg('home_win', 60)], 10).warnings.some((w) => w.kind === 'no_joint')).toBe(true);
    expect(quote([{ ...leg('ht_corners_over_4_5', 50), matchId: '2' }, leg('home_win', 60)], 10).combinedProbability).toBe(30);   // different matches multiply
  });
});
