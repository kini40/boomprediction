/** Languages the site is published in besides English. Each has its own section of the site: /it, /fr, /de, /pl. */
export type Lang = 'it' | 'fr' | 'de' | 'pl' | 'es' | 'nl';
export const LANGS: readonly Lang[] = ['it', 'fr', 'de', 'pl', 'es', 'nl'];

/**
 * The pages every language has. `hub` is the language's home page (/it). The others are written with the words people
 * of that country really search for, so their addresses differ per language.
 */
export type PageKey = 'hub' | 'today' | 'tomorrow' | 'acca' | 'league' | 'ucl' | 'uel';
export const PAGE_KEYS: readonly PageKey[] = ['hub', 'today', 'tomorrow', 'acca', 'league', 'ucl', 'uel'];

export interface PageText {
  /** Address inside the language's section; empty for the hub. */
  slug: string;
  h1: string;
  /** Candidate <title>s, longest first: the first one that fits a search result in full is used. */
  titles: string[];
  description: string;
  /** Paragraphs under the heading. */
  intro: string[];
}

export interface Block { h: string; p: string }

/** Strings for the weekend trebles and doubles card. `{pct}`, `{date}` and `{time}` are filled in by the card. */
export interface TrebleDict {
  title: string;
  titleWithDoubles: string;
  satSun: string;
  days: Record<'Saturday' | 'Sunday', string>;
  /** "Kick off {date} at {time}" */
  kickOff: string;
  multiple: string;
  double: string;
  /** "{kind} {market}": how a card's headline is put together, since word order differs by language. */
  headline: string;
  chanceBoth: string;
  chanceAll: string;
  lossDouble: string;
  lossTreble: string;
  /** Names of the groups of markets a card is built from, keyed by their English name. */
  families: Record<string, string>;
  /** Names of the markets, keyed by market key. */
  markets: Record<string, string>;
  /** "{n}" is the confidence figure. */
  confidence: string;
  /** BCP 47 tag used to format dates and times. */
  locale: string;
}

export interface Dict {
  lang: Lang;
  /** Value of the <html lang> attribute. */
  htmlLang: string;
  /** Language code in hreflang tags. */
  hreflang: string;
  locale: string;
  /** Time zone matches are shown in: where most of the language's readers live. */
  tz: string;
  /** The language's name in itself, for the language links. */
  langName: string;
  /** Slug of this language's own top league in the API. */
  leagueSlug: string;
  leagueName: string;
  /** The two European cups in the language. */
  cups: { ucl: string; uel: string };
  ui: {
    login: string;
    register: string;
    /** "{n}" is the confidence figure. */
    confidence: string;
    more: string;
    faq: string;
    tzNote: string;
    empty: string;
    /** "{league}" is the competition. */
    emptyLeague: string;
    strongest: string;
    weekMatches: string;
    table: string;
    /** #, club, played, won, drawn, lost, goal difference, points. */
    tableHead: string[];
    howTo: Block;
    cardsNote: string;
    tagline: string;
    responsible: string;
    allPages: string;
    languages: string;
    legal: string;
    legalNote: string;
    trackRecord: string;
    english: string;
    openMatch: string;
  };
  markets: Record<string, string>;
  pages: Record<PageKey, PageText>;
  hubBlocks: Block[];
  accaBlocks: Block[];
  faq: { q: string; a: string }[];
  treble: TrebleDict;
}
