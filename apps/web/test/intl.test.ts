import { describe, expect, it } from 'vitest';
import { MARKETS } from '../src/server/lib/markets';
import {
  alternatesFor, allIntlPaths, DICTS, englishAlternates, EN_PATH, intlPath, isLang, keyForSlug, LANGS, PAGE_KEYS,
} from '../src/lib/i18n';
import { dayLabel, zonedDay } from '../src/lib/i18n/time';
import { fitTitle, SITE, TITLE_LIMIT } from '../src/lib/site';
import { MARKET_PAGES } from '../src/lib/site';

const fits = (t: string) => t.length + 3 + SITE.name.length <= TITLE_LIMIT;

describe('translations', () => {
  it('cover the same pages, markets and card wording in every language', () => {
    for (const l of LANGS) {
      const d = DICTS[l];
      expect(d.lang).toBe(l);
      expect(Object.keys(d.pages).sort(), l).toEqual([...PAGE_KEYS].sort());
      for (const m of MARKETS) expect(d.markets[m], `${l} ${m}`).toBeTruthy();
      expect(d.treble.markets).toBe(d.markets);
      for (const fam of ['BTTS', 'BTTS No', 'Over 1.5 Goals', 'Over 2.5 Goals', 'Over 3.5 Goals', 'Under 2.5 Goals', 'Under 3.5 Goals', 'Double Chance', 'Win', 'Mixed']) {
        expect(d.treble.families[fam], `${l} ${fam}`).toBeTruthy();
      }
      expect(d.ui.tableHead).toHaveLength(8);
      expect(d.hubBlocks.length).toBeGreaterThanOrEqual(3);
      expect(d.accaBlocks).toHaveLength(3);
      expect(d.faq.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('keep every placeholder the code fills in, and leave no English or half-written text behind', () => {
    for (const l of LANGS) {
      const d = DICTS[l], t = d.treble;
      expect(d.ui.confidence).toContain('{n}');
      expect(d.ui.emptyLeague).toContain('{league}');
      expect(t.kickOff).toContain('{date}'); expect(t.kickOff).toContain('{time}');
      expect(t.headline).toContain('{kind}'); expect(t.headline).toContain('{market}');
      expect(t.confidence).toContain('{n}');
      expect(t.chanceBoth).toContain('{pct}'); expect(t.chanceAll).toContain('{pct}');
      const everything = JSON.stringify(d);
      expect(everything, l).not.toMatch(/\bTODO\b|undefined|lorem ipsum/);
    }
  });
});

describe('page addresses and titles', () => {
  it('are url-safe, unique inside a language, and unlike any English address', () => {
    const english = new Set(Object.values(EN_PATH).map((p) => p.slice(1)));
    for (const l of LANGS) {
      const slugs = PAGE_KEYS.filter((k) => k !== 'hub').map((k) => DICTS[l].pages[k].slug);
      expect(new Set(slugs).size).toBe(slugs.length);
      for (const s of slugs) { expect(s, `${l}/${s}`).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/); expect(english.has(s)).toBe(false); }
      expect(DICTS[l].pages.hub.slug).toBe('');
      for (const k of PAGE_KEYS) expect(keyForSlug(l, DICTS[l].pages[k].slug)).toBe(k === 'hub' ? undefined : k);
    }
    expect(allIntlPaths()).toHaveLength(LANGS.length * PAGE_KEYS.length);
    expect(new Set(allIntlPaths()).size).toBe(allIntlPaths().length);
  });

  it('keep the language prefixes away from the English pages', () => {
    for (const l of LANGS) expect(isLang(l)).toBe(true);
    expect(isLang('en')).toBe(false);
    expect(MARKET_PAGES.some((m) => LANGS.includes(m.slug as never))).toBe(false);
  });

  it('give every page a title that fits a search result in full and a description that does too', () => {
    for (const l of LANGS) for (const k of PAGE_KEYS) {
      const p = DICTS[l].pages[k], title = fitTitle(...p.titles);
      expect(fits(title), `${l}/${k}: ${title}`).toBe(true);
      expect(p.description.length, `${l}/${k} description`).toBeLessThanOrEqual(165);
      expect(p.description.length, `${l}/${k} description`).toBeGreaterThan(80);
      expect(p.intro.length).toBeGreaterThan(0);
    }
  });

  it('lead the main page of each country with the words people search for there', () => {
    expect(DICTS.it.pages.today.h1).toBe('Pronostici Calcio Oggi');
    expect(DICTS.it.pages.hub.titles[0]).toMatch(/^Pronostici Calcio/);
    expect(DICTS.fr.pages.hub.titles[0]).toMatch(/^Pronostic Foot/);
    expect(DICTS.de.pages.today.slug).toBe('wett-tipps-heute');
    expect(DICTS.de.pages.league.h1).toMatch(/Bundesliga Tipps/);
    expect(DICTS.pl.pages.hub.titles[0]).toMatch(/^Typy Bukmacherskie/);
    expect(DICTS.pl.pages.today.slug).toBe('typy-dnia');
    expect(DICTS.es.pages.hub.titles[0]).toMatch(/^Pronósticos de Fútbol/);
    expect(DICTS.nl.pages.league.slug).toBe('eredivisie-voorspellingen');
    expect(alternatesFor('es', 'league')).toEqual({ en: '/la-liga-predictions', 'x-default': '/la-liga-predictions', es: '/es/pronosticos-laliga' });
    expect(alternatesFor('nl', 'league')).toEqual({ en: '/eredivisie-predictions', 'x-default': '/eredivisie-predictions', nl: '/nl/eredivisie-voorspellingen' });
  });
});

describe('language links (hreflang)', () => {
  it('list the same group of pages from every page in it, so search engines accept them', () => {
    for (const k of ['hub', 'today', 'tomorrow', 'acca', 'ucl', 'uel'] as const) {
      const group = alternatesFor('it', k);
      for (const l of LANGS) expect(alternatesFor(l, k)).toEqual(group);
      expect(Object.keys(group).sort()).toEqual(['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'x-default']);
      expect(group.en).toBe(EN_PATH[k]);
      expect(group.fr).toBe(intlPath('fr', k));
      // and the English page lists them back
      expect(englishAlternates(EN_PATH[k] === '/' ? '' : EN_PATH[k].slice(1))).toEqual(group);
    }
  });

  it('link each national league to its English page, and a league with none to itself only', () => {
    expect(alternatesFor('it', 'league')).toEqual({ en: '/serie-a-predictions', 'x-default': '/serie-a-predictions', it: '/it/pronostici-serie-a' });
    expect(englishAlternates('serie-a-predictions')).toEqual(alternatesFor('it', 'league'));
    expect(englishAlternates('ligue-1-predictions')).toEqual(alternatesFor('fr', 'league'));
    expect(englishAlternates('bundesliga-predictions')).toEqual(alternatesFor('de', 'league'));
    expect(alternatesFor('pl', 'league')).toEqual({ en: '/ekstraklasa-predictions', 'x-default': '/ekstraklasa-predictions', pl: '/pl/typy-na-ekstraklase' });
    expect(englishAlternates('premier-league-predictions')).toBeUndefined();
    expect(englishAlternates('both-teams-to-score-predictions')).toBeUndefined();
  });
});

describe('local days', () => {
  it('start at midnight in the reader’s zone, in winter and in summer', () => {
    // 23:30 in Rome on 20 December is 22:30 UTC: still the 20th there, so "tomorrow" starts an hour from now.
    const winter = new Date('2026-12-20T22:30:00Z');
    expect(zonedDay(winter, 0, 'Europe/Rome')).toEqual({ from: '2026-12-19T23:00:00.000Z', to: '2026-12-20T23:00:00.000Z' });
    expect(zonedDay(winter, 1, 'Europe/Rome')).toEqual({ from: '2026-12-20T23:00:00.000Z', to: '2026-12-21T23:00:00.000Z' });
    // The same instant is already the 21st in Warsaw? No: Warsaw is also UTC+1 in winter, so the days line up.
    expect(zonedDay(winter, 0, 'Europe/Warsaw').from).toBe('2026-12-19T23:00:00.000Z');
    const summer = new Date('2026-07-01T12:00:00Z');
    expect(zonedDay(summer, 0, 'Europe/Paris')).toEqual({ from: '2026-06-30T22:00:00.000Z', to: '2026-07-01T22:00:00.000Z' });
    // After midnight local time it is already the next day, though UTC has not got there yet.
    expect(zonedDay(new Date('2026-07-01T22:30:00Z'), 0, 'Europe/Berlin').from).toBe('2026-07-01T22:00:00.000Z');
  });

  it('are 23 hours long when the clocks go forward and 25 when they go back', () => {
    const forward = zonedDay(new Date('2026-03-29T10:00:00Z'), 0, 'Europe/Berlin');
    expect((Date.parse(forward.to) - Date.parse(forward.from)) / 3_600_000).toBe(23);
    const back = zonedDay(new Date('2026-10-25T10:00:00Z'), 0, 'Europe/Berlin');
    expect((Date.parse(back.to) - Date.parse(back.from)) / 3_600_000).toBe(25);
  });

  it('roll over month ends and name the day in the language', () => {
    expect(zonedDay(new Date('2026-12-31T12:00:00Z'), 1, 'Europe/Rome').from).toBe('2026-12-31T23:00:00.000Z');
    expect(dayLabel('2026-12-19T23:00:00.000Z', 'it-IT', 'Europe/Rome')).toBe('Domenica 20 dicembre 2026');
    expect(dayLabel('2026-12-19T23:00:00.000Z', 'de-DE', 'Europe/Berlin')).toBe('Sonntag, 20. Dezember 2026');
  });
});
