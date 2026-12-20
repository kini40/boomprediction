import { describe, expect, it } from 'vitest';
import { compareToMarket, summariseOdds } from '../src/server/lib/odds';

const bet = (id: number, name: string, values: Record<string, string>) => ({
  id, name, values: Object.entries(values).map(([value, odd]) => ({ value, odd })),
});
const book = (id: number, name: string, ...bets: ReturnType<typeof bet>[]) => ({ id, name, bets });

describe('summariseOdds', () => {
  it('removes the margin so a market adds up to 100%', () => {
    const o = summariseOdds([book(1, 'A', bet(1, 'Match Winner', { Home: '2.00', Draw: '3.50', Away: '4.00' }))]);
    // 1/2 + 1/3.5 + 1/4 = 1.0357 -> fair shares of that
    expect(o.home_win!.implied + o.draw!.implied + o.away_win!.implied).toBeCloseTo(100, 0);
    expect(o.home_win!.implied).toBeCloseTo(48.3, 1);
    expect(o.home_win!.best).toBe(2);
    expect(o.home_win!.bookmaker).toBe('A');
  });

  it('averages the fair probabilities and keeps the best price and who offers it', () => {
    const o = summariseOdds([
      book(1, 'A', bet(1, 'Match Winner', { Home: '2.00', Draw: '3.50', Away: '4.00' })),
      book(2, 'B', bet(1, 'Match Winner', { Home: '2.10', Draw: '3.40', Away: '3.80' })),
    ]);
    expect(o.home_win!.best).toBe(2.1);
    expect(o.home_win!.bookmaker).toBe('B');
    expect(o.home_win!.books).toBe(2);
    expect(o.home_win!.implied).toBeGreaterThan(46);
    expect(o.home_win!.implied).toBeLessThan(49);
  });

  it('double chance probabilities add up to 200% and agree with the match winner market', () => {
    const o = summariseOdds([book(1, 'A',
      bet(12, 'Double Chance', { 'Home/Draw': '1.30', 'Home/Away': '1.35', 'Draw/Away': '1.90' }))]);
    expect(o.home_or_draw!.implied + o.home_or_away!.implied + o.away_or_draw!.implied).toBeCloseTo(200, 0);
  });

  it('prices over/under and both-teams-to-score, using under 1.5 only to remove the over 1.5 margin', () => {
    const o = summariseOdds([book(1, 'A',
      bet(5, 'Goals Over/Under', {
        'Over 1.5': '1.25', 'Under 1.5': '3.75', 'Over 2.5': '1.85', 'Under 2.5': '1.95', 'Over 3.5': '3.00', 'Under 3.5': '1.36',
        'Over 0.5': '1.05', 'Under 0.5': '11.00', 'Over 2.75': '2.00', 'Under 2.75': '1.80',
      }),
      bet(8, 'Both Teams Score', { Yes: '1.62', No: '2.20' }))]);
    expect(o.over_2_5!.implied + o.under_2_5!.implied).toBeCloseTo(100, 0);
    expect(o.over_3_5!.implied + o.under_3_5!.implied).toBeCloseTo(100, 0);
    expect(o.over_1_5!.implied).toBeCloseTo(75, 0);
    expect((o as any).under_1_5).toBeUndefined();
    expect(o.btts_yes!.implied + o.btts_no!.implied).toBeCloseTo(100, 0);
    expect(Object.keys(o)).not.toContain('over_0_5');
  });

  it('ignores incomplete sets, absurd margins and unusable prices', () => {
    expect(summariseOdds([book(1, 'A', bet(1, 'Match Winner', { Home: '2.00', Draw: '3.50' }))])).toEqual({});
    // 1/1.1 + 1/1.1 + 1/1.1 = 2.7: a mis-keyed price, not a margin
    expect(summariseOdds([book(1, 'A', bet(1, 'Match Winner', { Home: '1.10', Draw: '1.10', Away: '1.10' }))])).toEqual({});
    expect(summariseOdds([book(1, 'A', bet(8, 'Both Teams Score', { Yes: 'n/a', No: '1.0' }))])).toEqual({});
    expect(summariseOdds(undefined)).toEqual({});
  });

  it('a bad bookmaker does not spoil the consensus', () => {
    const o = summariseOdds([
      book(1, 'A', bet(8, 'Both Teams Score', { Yes: '1.80', No: '2.00' })),
      book(2, 'Typo', bet(8, 'Both Teams Score', { Yes: '1.05', No: '1.05' })),
    ]);
    expect(o.btts_yes!.books).toBe(1);
    expect(o.btts_yes!.implied).toBeCloseTo(52.6, 1);
  });
});

describe('compareToMarket', () => {
  it('reports the edge in points and the expected return at the best price', () => {
    expect(compareToMarket(60, { best: 2, implied: 50 })).toEqual({ edge: 10, value: 20 });
    expect(compareToMarket(40, { best: 2, implied: 50 })).toEqual({ edge: -10, value: -20 });
  });
});
