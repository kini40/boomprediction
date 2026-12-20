import { describe, expect, it } from 'vitest';
import { matchSeo } from '../src/lib/matchSeo';
import type { Match } from '../src/lib/types';

const match = (over: Partial<Match> = {}) => ({
  id: '06c7a3b7-1111-4222-8333-444455556666', sport: 'football', league: { id: 1, slug: 'epl', name: 'Premier League', country: 'England' },
  kickoffAt: '2026-12-15T19:45:00.000Z', venue: null, changedAt: '2026-12-15T10:00:00.000Z', status: 'upcoming', clock: null, homeScore: null, awayScore: null,
  home: { id: 1, name: 'Arsenal', shortName: null, colors: { primary: '#fff', secondary: '#000' } },
  away: { id: 2, name: 'Chelsea', shortName: null, colors: { primary: '#fff', secondary: '#000' } },
  tip: null, markets: [], ...over,
}) as Match;

describe('match page structured data', () => {
  it('names the stadium and city as the event location, and has no superEvent', () => {
    const ld = matchSeo(match({ venue: { name: 'Emirates Stadium', city: 'London' } })).jsonLd as any;
    expect(ld['@type']).toBe('SportsEvent');
    expect(ld.location).toEqual({ '@type': 'Place', name: 'Emirates Stadium', address: { '@type': 'PostalAddress', addressLocality: 'London', addressCountry: 'England' } });
    expect(ld).not.toHaveProperty('superEvent');
  });
  it('still has a location when only the city, or nothing, is known', () => {
    expect((matchSeo(match({ venue: { name: null, city: 'London' } })).jsonLd as any).location.name).toBe('London');
    const none = (matchSeo(match()).jsonLd as any).location;
    expect(none).toEqual({ '@type': 'Place', name: 'England', address: { '@type': 'PostalAddress', addressCountry: 'England' } });
  });
});
