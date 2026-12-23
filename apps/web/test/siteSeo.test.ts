import { describe, expect, it } from 'vitest';
import {
  ACCA_PAGE, accaTitle, DATE_PAGES, dateTitle, DAY_PAGES, LEAGUE_PAGES, LEGAL_PAGES, MARKET_PAGES, marketTitle, SITE, TITLE_LIMIT,
} from '../src/lib/site';

const fits = (t: string) => t.length + 3 + SITE.name.length <= TITLE_LIMIT;

describe('landing page addresses', () => {
  it('are all different, so no page hides another', () => {
    const slugs = [...DATE_PAGES, ...LEAGUE_PAGES, ...DAY_PAGES, ...MARKET_PAGES, ...LEGAL_PAGES, ACCA_PAGE].map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('has a page for the leagues people search for most in Europe', () => {
    const names = LEAGUE_PAGES.map((l) => l.name);
    for (const n of ['Premier League', 'Championship', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1', 'Eredivisie', 'Champions League', 'Europa League']) expect(names).toContain(n);
    expect(new Set(LEAGUE_PAGES.map((l) => l.leagueSlug)).size).toBe(LEAGUE_PAGES.length);
  });
});

describe('page titles', () => {
  it('lead with the words people type, and fit a search result in full', () => {
    for (const d of DATE_PAGES) { const t = dateTitle(d.name); expect(fits(t), t).toBe(true); expect(t).toContain('Football Tips & Predictions'); }
    const acca = accaTitle();
    expect(fits(acca), acca).toBe(true);
    expect(acca).toMatch(/^Football Accumulator Tips/);
    for (const m of MARKET_PAGES) { const t = marketTitle(m); expect(fits(t), t).toBe(true); }
  });

  it('call both teams to score by the name people use for it', () => {
    const btts = MARKET_PAGES.find((m) => m.slug === 'both-teams-to-score-predictions')!;
    expect(marketTitle(btts)).toBe('BTTS Tips & Both Teams to Score Predictions');
    expect(marketTitle(MARKET_PAGES.find((m) => m.slug === 'over-2-5-goals-predictions')!)).toBe('Over 2.5 Goals Predictions & Tips Today');
  });

  it('keep the home page description a search result can show in full', () => {
    expect(SITE.description.length).toBeLessThanOrEqual(160);
    expect(SITE.description).toMatch(/football tips and predictions/i);
  });
});
