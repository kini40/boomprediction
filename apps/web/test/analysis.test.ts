import { describe, expect, it } from 'vitest';
import { chooseTip, MARKET_BASE_RATE, TIP_HANDICAP, xgFromProviderStats } from '../src/server/lib/analysis';
import { footballMarketConfidence } from '../src/server/lib/predictor';

const block = (played: number, forHome: string, againstHome: string, forAway = forHome, againstAway = againstHome) => ({
  league: {
    fixtures: { played: { home: played, away: played, total: played * 2 } },
    goals: {
      for: { average: { home: forHome, away: forAway, total: forHome } },
      against: { average: { home: againstHome, away: againstAway, total: againstHome } },
    },
  },
});
const last5 = (played: number, f: string, a: string) => ({ last_5: { played, goals: { for: { average: f }, against: { average: a } } } });

describe('match analysis', () => {
  it('models a match from provider form averages', () => {
    const xg = xgFromProviderStats(block(10, '2.0', '0.8'), block(10, '1.0', '1.6'));
    expect(xg).not.toBeNull();
    expect(xg![0]).toBeGreaterThan(xg![1]); // strong home attack vs leaky away defence
  });

  it('refuses to model teams with too few games or missing data', () => {
    expect(xgFromProviderStats(block(2, '3.0', '0.2'), block(10, '1.0', '1.0'))).toBeNull();
    expect(xgFromProviderStats(null, block(10, '1.0', '1.0'))).toBeNull();
    expect(xgFromProviderStats({ league: { fixtures: { played: { home: 9, away: 9 } } } }, block(9, '1', '1'))).toBeNull();
  });

  it('falls back to season averages, then the last five games, when venue splits are thin', () => {
    // 3 home games each: too few for venue form, but 6 games in total
    const thin = (h: string, a: string) => ({ league: { fixtures: { played: { home: 3, away: 3, total: 6 } }, goals: { for: { average: { home: h, away: h, total: h } }, against: { average: { home: a, away: a, total: a } } } } });
    expect(xgFromProviderStats(thin('2.0', '0.8'), thin('1.0', '1.6'))).not.toBeNull();
    // cup tie: no competition block at all, only recent games
    const cup = xgFromProviderStats(last5(5, '2.0', '0.6'), last5(5, '0.8', '1.8'));
    expect(cup).not.toBeNull();
    expect(cup![0]).toBeGreaterThan(cup![1]);
  });

  it('shrinks tiny samples so a hot streak is not over-trusted', () => {
    const small = xgFromProviderStats(block(4, '4.0', '0.0'), block(4, '1.3', '1.3'))!;
    const big = xgFromProviderStats(block(30, '4.0', '0.0'), block(30, '1.3', '1.3'))!;
    expect(small[0]).toBeLessThan(big[0]);
  });

  it('always publishes one tip and prefers the market that beats its own base rate', () => {
    // over 1.5 at 85% barely beats its 76% base rate; a 66% home win beats 44% by far more
    const tip = chooseTip({ over_1_5: 85, home_win: 66, home_or_draw: 80 }, MARKET_BASE_RATE, 55)!;
    expect(tip.market).toBe('home_win');
    expect(tip.score).toBeGreaterThan(20);
    // nothing reaches the floor: fall back to the most probable non-draw market
    expect(chooseTip({ draw: 40, home_win: 38, over_2_5: 45 }, MARKET_BASE_RATE, 55)!.market).toBe('over_2_5');
    expect(chooseTip({}, MARKET_BASE_RATE, 55)).toBeNull();
  });

  it('lets over 1.5 and under 3.5 win when they are clearly the strongest, and varies the mix as one market fills up', () => {
    expect(chooseTip({ over_1_5: 94, home_win: 50, under_2_5: 50 }, MARKET_BASE_RATE, 55)!.market).toBe('over_1_5');
    expect(chooseTip({ under_3_5: 96, over_2_5: 56, home_win: 50 }, MARKET_BASE_RATE, 55)!.market).toBe('under_3_5');
    // same match, but over 1.5 already makes up half of today's tips: the next-best market is chosen
    const conf = { over_1_5: 90, home_or_draw: 84, btts_yes: 60 };
    expect(chooseTip(conf, MARKET_BASE_RATE, 55)!.market).toBe('over_1_5');
    expect(chooseTip(conf, MARKET_BASE_RATE, 55, { over_1_5: 0.5 })!.market).toBe('home_or_draw');
  });

  it('never publishes the draw as the tip', () => {
    expect(chooseTip({ draw: 99, home_win: 30 }, MARKET_BASE_RATE, 55)!.market).toBe('home_win');
  });

  it('gives a mix of markets across different fixtures, not just over 1.5', () => {
    const fixtures: [number, number][] = [[2.6, 0.7], [0.7, 2.4], [1.2, 1.1], [0.9, 0.7], [1.9, 1.8], [2.2, 0.9], [1.0, 1.0]];
    const tips = fixtures.map(([h, a]) => chooseTip(footballMarketConfidence(h, a), MARKET_BASE_RATE, 55)!.market);
    expect(new Set(tips).size).toBeGreaterThanOrEqual(3);
    expect(tips.filter((m) => m === 'over_1_5').length).toBeLessThan(fixtures.length / 2);
  });
});

describe('tip handicap', () => {
  it('holds back under 3.5 goals by default, so a close call goes to the other market', () => {
    // skill = (confidence - base rate) / (100 - base rate): under 3.5 = (83 - 72) / 28 = 39.3, over 2.5 = (69 - 53) / 47 = 34.0
    const conf = { under_3_5: 83, over_2_5: 69 };
    expect(chooseTip(conf, MARKET_BASE_RATE, 55, {}, {})!.market).toBe('under_3_5');          // no handicap
    expect(chooseTip(conf, MARKET_BASE_RATE, 55)!.market).toBe('over_2_5');                    // the default handicap
    expect(TIP_HANDICAP.under_3_5).toBeGreaterThan(0);
  });

  it('only takes points off the choice: a strong under 3.5 pick is still made, with its own score and confidence', () => {
    const tip = chooseTip({ under_3_5: 96, over_2_5: 56, home_win: 50 }, MARKET_BASE_RATE, 55)!;
    expect(tip.market).toBe('under_3_5');
    expect(tip.score).toBeCloseTo(((96 - 72) / 28) * 100, 0);
  });

  it('applies whatever handicap it is given', () => {
    const conf = { home_win: 70, over_2_5: 70 };
    const free = chooseTip(conf, MARKET_BASE_RATE, 55, {}, {})!.market;
    const other = free === 'home_win' ? 'over_2_5' : 'home_win';
    expect(chooseTip(conf, MARKET_BASE_RATE, 55, {}, { [free]: 50 })!.market).toBe(other);
  });
});
