import { describe, expect, it } from 'vitest';
import { matchPath, matchSlug, refFromSlug } from '../src/lib/matchPath';

const m = { id: '06c7a3b7-1111-4222-8333-444455556666', kickoffAt: '2026-12-15T19:45:00.000Z', home: { name: 'Omonia Aradippou' }, away: { name: 'Ömonia Nicosia FC' } };

describe('match page addresses', () => {
  it('reads like the fixture and ends with the id prefix', () => {
    expect(matchSlug(m)).toBe('omonia-aradippou-vs-omonia-nicosia-fc-15-12-2026-06c7a3b7');
    expect(matchPath(m)).toBe('/predictions/omonia-aradippou-vs-omonia-nicosia-fc-15-12-2026-06c7a3b7');
  });
  it('finds the id prefix again, and rejects addresses without one', () => {
    expect(refFromSlug(matchSlug(m))).toBe('06c7a3b7');
    expect(refFromSlug('arsenal-vs-chelsea')).toBeNull();
  });
});
