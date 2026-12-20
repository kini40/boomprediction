import { de } from './de';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';
import { nl } from './nl';
import { pl } from './pl';
import { LANGS, PAGE_KEYS, type Dict, type Lang, type PageKey } from './types';

export { LANGS, PAGE_KEYS };
export type { Dict, Lang, PageKey };

export const DICTS: Record<Lang, Dict> = { it, fr, de, pl, es, nl };

export const isLang = (s: string): s is Lang => (LANGS as readonly string[]).includes(s);

/** Address of a page inside a language's section. */
export const intlPath = (lang: Lang, key: PageKey) => (key === 'hub' ? `/${lang}` : `/${lang}/${DICTS[lang].pages[key].slug}`);

/** The page a slug belongs to, or undefined. The hub has no slug of its own. */
export const keyForSlug = (lang: Lang, slug: string): PageKey | undefined =>
  PAGE_KEYS.find((k) => k !== 'hub' && DICTS[lang].pages[k].slug === slug);

/** Competitions each language's pages list, by their slug in the API. */
export const COMPETITION: Record<'ucl' | 'uel', string> = { ucl: 'ucl', uel: 'uel' };
export const leagueSlugFor = (lang: Lang, key: PageKey): string | undefined =>
  key === 'league' ? DICTS[lang].leagueSlug : key === 'ucl' || key === 'uel' ? COMPETITION[key] : undefined;

/** Pages that exist in every language and in English: they point at each other with hreflang. */
type Shared = Exclude<PageKey, 'league'>;
const SHARED: readonly Shared[] = ['hub', 'today', 'tomorrow', 'acca', 'ucl', 'uel'];
const isShared = (k: PageKey): k is Shared => (SHARED as readonly PageKey[]).includes(k);

/** The English page for each shared page. */
export const EN_PATH: Record<Shared, string> = {
  hub: '/', today: '/football-predictions-today', tomorrow: '/football-predictions-tomorrow', acca: '/football-accumulator-tips',
  ucl: '/champions-league-predictions', uel: '/europa-league-predictions',
};
/** A language's own league page and the English page about the same league, where there is one. */
export const EN_LEAGUE: Record<Lang, string | undefined> = {
  it: '/serie-a-predictions', fr: '/ligue-1-predictions', de: '/bundesliga-predictions', pl: '/ekstraklasa-predictions',
  es: '/la-liga-predictions', nl: '/eredivisie-predictions',
};

/** hreflang links for a translated page. Every page in a group must list the whole group, or search engines ignore the links. */
export function alternatesFor(lang: Lang, key: PageKey): Record<string, string> {
  if (isShared(key)) {
    const out: Record<string, string> = { en: EN_PATH[key], 'x-default': EN_PATH[key] };
    for (const l of LANGS) out[DICTS[l].hreflang] = intlPath(l, key);
    return out;
  }
  const en = EN_LEAGUE[lang];
  return { ...(en ? { en, 'x-default': en } : {}), [DICTS[lang].hreflang]: intlPath(lang, key) };
}

/** hreflang links for an English page, or undefined when it has no translation. `slug` is '' for the home page. */
export function englishAlternates(slug: string): Record<string, string> | undefined {
  const path = slug ? `/${slug}` : '/';
  const shared = SHARED.find((k) => EN_PATH[k] === path);
  if (shared) return alternatesFor('it', shared);
  const lang = LANGS.find((l) => EN_LEAGUE[l] === path);
  if (lang) return { en: path, 'x-default': path, [DICTS[lang].hreflang]: intlPath(lang, 'league') };
  return undefined;
}

/** Every translated page, for the sitemap. */
export const allIntlPaths = (): string[] => LANGS.flatMap((l) => PAGE_KEYS.map((k) => intlPath(l, k)));
