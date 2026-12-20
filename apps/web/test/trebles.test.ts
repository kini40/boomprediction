import { describe, expect, it } from 'vitest';
import { pickTreble } from '../src/server/services/trebles';
import type { MatchDTO } from '../src/server/services/matches';

let n = 0;
type Mk = { market: string; confidence: number; price: number | null; edge?: number };
function match(league: string, kickoff: string, markets: Mk[], over: Partial<MatchDTO> = {}): MatchDTO {
  n++;
  return {
    id: `id-${n}`, sport: 'football', league: { id: 1, slug: league.toLowerCase(), name: league, country: null, logoUrl: null, flagUrl: null },
    kickoffAt: kickoff, status: 'upcoming', clock: null, homeScore: null, awayScore: null,
    home: { id: n * 2, name: `Home ${n}`, shortName: null, logoUrl: null, colors: { primary: '#000', secondary: '#fff' } },
    away: { id: n * 2 + 1, name: `Away ${n}`, shortName: null, logoUrl: null, colors: { primary: '#000', secondary: '#fff' } },
    analysis: 'picked', retro: false, tip: null, events: [],
    markets: markets.map((k) => ({
      market: k.market as any, label: k.market, confidence: k.confidence, selected: false,
      odds: k.price == null ? null : { price: k.price, bookmaker: 'b', implied: 50, books: 5, edge: k.edge ?? 2, value: 1, updatedAt: '2026-12-19T00:00:00Z' },
    })),
    ...over,
  } as MatchDTO;
}
const btts = (confidence: number, price: number): Mk => ({ market: 'btts_yes', confidence, price });

describe('weekend trebles', () => {
  it('takes the three most confident legs of one market, with the prices multiplied', () => {
    const t = pickTreble([
      match('Premier League', '2026-12-19T12:30:00Z', [btts(70, 1.53)]),
      match('Premier League', '2026-12-19T15:00:00Z', [btts(66, 1.76)]),
      match('Premier League', '2026-12-19T17:30:00Z', [btts(64, 1.57)]),
      match('Premier League', '2026-12-19T17:30:00Z', [btts(61, 1.5)]),
    ], 'saturday', 'Saturday')!;
    expect(t.legs.map((l) => l.confidence)).toEqual([70, 66, 64]);
    expect(t.league).toBe('Premier League');
    expect(t.market).toBe('BTTS');
    expect(t.odds).toBe(4.23);
    expect(t.chance).toBe(29.6);
    expect(t.kickoffAt).toBe('2026-12-19T12:30:00Z');
  });

  it('needs three priced picks: unpriced, weak, short-priced or market-disliked legs are skipped', () => {
    const t = pickTreble([
      match('A', '2026-12-19T12:00:00Z', [btts(70, 1.5)]),
      match('A', '2026-12-19T13:00:00Z', [btts(70, 1.5)]),
      match('A', '2026-12-19T14:00:00Z', [{ market: 'btts_yes', confidence: 80, price: null }]),
      match('A', '2026-12-19T15:00:00Z', [btts(55, 1.9)]),
      match('A', '2026-12-19T16:00:00Z', [btts(75, 1.3)]),
      match('A', '2026-12-19T17:00:00Z', [{ market: 'btts_yes', confidence: 75, price: 1.6, edge: -8 }]),
    ], 'saturday', 'Saturday');
    expect(t).toBeNull();
  });

  it('skips postponed and started matches, and uses one leg per match', () => {
    const t = pickTreble([
      match('A', '2026-12-19T12:00:00Z', [btts(70, 1.5)], { clock: 'Postponed' }),
      match('A', '2026-12-19T13:00:00Z', [btts(70, 1.5)], { status: 'live' }),
      match('A', '2026-12-19T14:00:00Z', [btts(70, 1.5), { market: 'over_2_5', confidence: 80, price: 1.5 }]),
      match('A', '2026-12-19T15:00:00Z', [btts(68, 1.5)]),
    ], 'saturday', 'Saturday');
    expect(t).toBeNull();
  });

  it('prefers one competition unless a mixed treble is clearly stronger', () => {
    const mixed = [
      match('Serie A', '2026-12-20T12:00:00Z', [btts(80, 1.5)]),
      match('Bundesliga', '2026-12-20T13:00:00Z', [btts(79, 1.5)]),
      match('La Liga', '2026-12-20T14:00:00Z', [btts(78, 1.5)]),
      match('Premier League', '2026-12-20T15:00:00Z', [btts(68, 1.7)]),
      match('Premier League', '2026-12-20T16:00:00Z', [btts(67, 1.7)]),
      match('Premier League', '2026-12-20T17:00:00Z', [btts(66, 1.7)]),
    ];
    expect(pickTreble(mixed, 'sunday', 'Sunday')!.league).toBeNull();
    const close = [
      match('Serie A', '2026-12-20T12:00:00Z', [btts(70, 1.5)]),
      match('Bundesliga', '2026-12-20T13:00:00Z', [btts(69, 1.5)]),
      match('La Liga', '2026-12-20T14:00:00Z', [btts(68, 1.5)]),
      match('Premier League', '2026-12-20T15:00:00Z', [btts(66, 1.7)]),
      match('Premier League', '2026-12-20T16:00:00Z', [btts(65, 1.7)]),
      match('Premier League', '2026-12-20T17:00:00Z', [btts(64, 1.7)]),
    ];
    expect(pickTreble(close, 'sunday', 'Sunday')!.league).toBe('Premier League');
  });

  it('mixes double-chance picks into one treble', () => {
    const t = pickTreble([
      match('A', '2026-12-19T12:00:00Z', [{ market: 'home_or_draw', confidence: 80, price: 1.45 }]),
      match('A', '2026-12-19T13:00:00Z', [{ market: 'away_or_draw', confidence: 75, price: 1.5 }]),
      match('A', '2026-12-19T14:00:00Z', [{ market: 'home_or_draw', confidence: 72, price: 1.5 }]),
    ], 'saturday', 'Saturday')!;
    expect(t.market).toBe('Double Chance');
    expect(t.legs.map((l) => l.market)).toEqual(['home_or_draw', 'away_or_draw', 'home_or_draw']);
  });
});
