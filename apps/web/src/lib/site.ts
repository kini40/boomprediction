/** Public-site settings: address, contact links (set in the environment, never invented) and the SEO landing pages. */

/** Search results cut titles at about 60 characters, suffix included: pick the first variant that fits. */
export const TITLE_LIMIT = 60;
export const fitTitle = (...variants: string[]) =>
  variants.find((t) => t.length + 3 + SITE.name.length <= TITLE_LIMIT) ?? variants[variants.length - 1];

export const SITE = {
  name: 'Premier Predictz',
  /** Public address of the website, no trailing slash (used for canonical links, the sitemap and structured data). */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  tagline: 'Accurate Football Prediction Site',
  description:
    'Free football tips and predictions for today and tomorrow across the Premier League, La Liga, Serie A, Bundesliga and more, each with a confidence rating.',
} as const;

/** Contact links appear in the footer only when they are set. */
export const CONTACT = {
  email: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? '',
  facebook: process.env.NEXT_PUBLIC_FACEBOOK_URL ?? '',
  telegram: process.env.NEXT_PUBLIC_TELEGRAM_URL ?? '',
  whatsapp: process.env.NEXT_PUBLIC_WHATSAPP_URL ?? '',
  x: process.env.NEXT_PUBLIC_X_URL ?? '',
};

/**
 * Who runs the site. Google (and the law in most countries) expects the operator to be named on the site, and the privacy
 * policy to name the data controller. Set these in the environment before launch; nothing is invented when they are empty.
 */
export const OPERATOR = {
  name: process.env.NEXT_PUBLIC_OPERATOR_NAME ?? '',
  address: process.env.NEXT_PUBLIC_OPERATOR_ADDRESS ?? '',
  /** Company or business registration number, if the business has one. */
  registration: process.env.NEXT_PUBLIC_OPERATOR_REGISTRATION ?? '',
};

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export interface MarketPage {
  slug: string;
  /** Short name used in links and headings. */
  name: string;
  /** What people more often type for this market ("BTTS" for both teams to score); it leads the page title and heading. */
  alias?: string;
  /** Market keys from the API (`markets[].market`); a match is listed under its strongest one. */
  markets: string[];
  /** One plain-language paragraph of what the market is, shown at the top of the page. */
  about: string;
}

export const MARKET_PAGES: MarketPage[] = [
  { slug: '1x2-predictions', name: '1X2', markets: ['home_win', 'draw', 'away_win'],
    about: 'The 1X2 market is the full-time result: 1 for a home win, X for a draw and 2 for an away win. The model turns each side’s expected goals into a probability for all three outcomes, so the most likely result for every fixture is ranked below.' },
  { slug: 'over-1-5-goals-predictions', name: 'Over 1.5 Goals', markets: ['over_1_5'],
    about: 'Over 1.5 goals wins when a match has two or more goals in total. It is the safest of the common goals lines, so the probabilities are high and the price on offer is short.' },
  { slug: 'over-2-5-goals-predictions', name: 'Over 2.5 Goals', markets: ['over_2_5'],
    about: 'Over 2.5 goals wins when a match has three or more goals. It is the most popular goals line, and the model reads it straight off the same scoreline grid as every other market.' },
  { slug: 'under-3-5-goals-predictions', name: 'Under 3.5 Goals', markets: ['under_3_5'],
    about: 'Under 3.5 goals wins when a match finishes with three goals or fewer. It suits tighter, lower-scoring fixtures, which the Dixon-Coles adjustment in the model treats with extra care.' },
  { slug: 'both-teams-to-score-predictions', name: 'Both Teams to Score', alias: 'BTTS', markets: ['btts_yes'],
    about: 'Both teams to score (BTTS, or GG) wins when each side scores at least once. The model compares each side’s scoring record with the other side’s defensive record to rate how likely it is.' },
  { slug: 'under-2-5-goals-predictions', name: 'Under 2.5 Goals', markets: ['under_2_5'],
    about: 'Under 2.5 goals wins when a match finishes with two goals or fewer. It suits cagey, low-scoring fixtures, and the model reads it from the same scoreline grid as every other goals line.' },
  { slug: 'over-3-5-goals-predictions', name: 'Over 3.5 Goals', markets: ['over_3_5'],
    about: 'Over 3.5 goals wins when a match has four or more goals. It pays more than the lower lines because it happens less often, so only matches where both sides are expected to score freely rate highly.' },
  { slug: 'btts-no-predictions', name: 'Both Teams Not to Score', markets: ['btts_no'],
    about: 'Both teams not to score (BTTS No) wins when at least one side fails to score, including goalless draws and clean-sheet wins. The model rates it highest where one team is strong in defence or weak in attack.' },
  { slug: 'draw-predictions', name: 'Draw', markets: ['draw'],
    about: 'A draw is the hardest result to predict because it is rarely the single most likely outcome. These are the matches where the model gives the draw its highest probability, usually evenly matched, low-scoring fixtures.' },
  { slug: 'double-chance-predictions', name: 'Double Chance', markets: ['home_or_draw', 'away_or_draw', 'home_or_away'],
    about: 'Double chance covers two of the three results in one bet: home or draw (1X), away or draw (X2) or home or away (12). It lowers risk because two outcomes win.' },
];

export interface LeaguePage {
  slug: string;
  /** The league's slug in the API (`/leagues/:slug`). */
  leagueSlug: string;
  /** Short name used in headings and links. */
  name: string;
  about: string;
}

export const LEAGUE_PAGES: LeaguePage[] = [
  { slug: 'premier-league-predictions', leagueSlug: 'epl', name: 'Premier League',
    about: 'The English Premier League is one of the most-watched football leagues in the world and one of the best covered for statistics. These Premier League predictions rate every fixture with the same goals model, so you can compare the result, goals and both-teams-to-score picks across the whole round.' },
  { slug: 'la-liga-predictions', leagueSlug: 'laliga', name: 'La Liga',
    about: 'La Liga brings together attacking giants and compact defensive sides. The model rates each team’s attack and defence within La Liga itself, so a result, goals or BTTS pick reflects how teams really score and concede there.' },
  { slug: 'serie-a-predictions', leagueSlug: 'seriea', name: 'Serie A',
    about: 'Italian Serie A has a reputation for tight, tactical matches, which is where the Dixon-Coles adjustment in our model helps most: it corrects the probability of low-scoring results such as 0-0, 1-0 and 1-1.' },
  { slug: 'bundesliga-predictions', leagueSlug: 'bundesliga', name: 'Bundesliga',
    about: 'The German Bundesliga is known for goals, so goals-line picks such as over 1.5 and over 2.5 are a natural fit. Every Bundesliga prediction is scored from home and away form and weighted towards recent results.' },
  { slug: 'ligue-1-predictions', leagueSlug: 'ligue1', name: 'Ligue 1',
    about: 'France’s Ligue 1 has a few leading clubs and many evenly matched sides. The model rates all of them within Ligue 1, so you can see where a favourite is clearly stronger and where a match is close.' },
  { slug: 'champions-league-predictions', leagueSlug: 'ucl', name: 'Champions League',
    about: 'The UEFA Champions League brings together clubs from different leagues, which can make a match harder to call. Check the confidence rating on each pick, and read each team’s recent form and head-to-head record on the match page.' },
  { slug: 'europa-league-predictions', leagueSlug: 'uel', name: 'Europa League',
    about: 'UEFA Europa League fixtures mix big clubs with sides from smaller leagues. Use these Europa League predictions together with each team’s recent form and head-to-head record on the match page.' },
  { slug: 'championship-predictions', leagueSlug: 'championship-40', name: 'Championship',
    about: 'The EFL Championship is the second tier of English football and one of the busiest leagues in Europe, with 24 clubs and a heavy fixture list. The model rates every club within the Championship itself, so a result, goals or BTTS pick reflects how these teams really score and concede.' },
  { slug: 'eredivisie-predictions', leagueSlug: 'eredivisie-88', name: 'Eredivisie',
    about: 'The Dutch Eredivisie has a reputation for open, attacking football and plenty of goals. The model rates each club against the rest of the Eredivisie, so you can compare the result, goals and BTTS picks for every fixture on one page.' },
  { slug: 'scottish-premiership-predictions', leagueSlug: 'premiership-179', name: 'Scottish Premiership',
    about: 'The Scottish Premiership is dominated by a handful of clubs, with a long gap to the rest, and it splits into two groups for the final rounds of the season. The model rates every club within the Scottish league itself, so a result, goals or BTTS pick reflects how these teams really score and concede.' },
  { slug: 'primeira-liga-predictions', leagueSlug: 'primeira-liga-94', name: 'Primeira Liga',
    about: 'Portugal’s Primeira Liga is led by Benfica, Porto and Sporting, with many tighter matches below them. The model rates each club within the Primeira Liga, so you can compare result, goals and BTTS picks for the whole round on one page.' },
  { slug: 'super-lig-predictions', leagueSlug: 'super-lig-203', name: 'Turkish Super Lig',
    about: 'The Turkish Super Lig is known for passionate home crowds and a strong home advantage. The model adds that home edge for each club from its own Super Lig results, and weights recent matches more heavily.' },
  { slug: 'ekstraklasa-predictions', leagueSlug: 'ekstraklasa-106', name: 'Ekstraklasa',
    about: 'The Polish Ekstraklasa is an evenly matched league where favourites are rarely safe. The model rates each club within the Ekstraklasa itself, so you can see where one side is clearly stronger and where the match is close.' },
  { slug: 'conference-league-predictions', leagueSlug: 'uecl', name: 'Conference League',
    about: 'The UEFA Europa Conference League covers clubs from a wide range of leagues. The confidence rating shows how strongly the model rates each pick, so favour the higher figures and check the form data first.' },
];

/** Accumulator tips: not a market of its own (a bet slip is built from several matches), so it has its own page rather than a MARKET_PAGES entry. */
export const ACCA_PAGE = { slug: 'football-accumulator-tips', name: 'Football Accumulator Tips' } as const;

/** "football tips today" is searched about four times as often as "football predictions today", so the title carries both. */
export const dateTitle = (name: string) => fitTitle(`Football Tips & Predictions ${name} – Free`, `Football Tips & Predictions ${name}`, `Football Predictions ${name}`);
export const accaTitle = () => fitTitle('Football Accumulator Tips & Acca Picks – Free', 'Football Accumulator Tips & Acca Picks', ACCA_PAGE.name);
export const marketTitle = (m: Pick<MarketPage, 'name' | 'alias'>) => m.alias
  ? fitTitle(`${m.alias} Tips & ${m.name} Predictions`, `${m.alias} Tips & Predictions Today`, `${m.alias} Tips`)
  : fitTitle(`${m.name} Predictions & Tips Today`, `${m.name} Predictions & Tips`, `${m.name} Predictions`);

export interface DatePage { slug: string; offset: number; name: string }
export const DATE_PAGES: DatePage[] = [
  { slug: 'football-predictions-today', offset: 0, name: 'Today' },
  { slug: 'football-predictions-tomorrow', offset: 1, name: 'Tomorrow' },
];

export interface DayPage { slug: string; weekday: number; name: string }
/** Indexed by weekday number (0 = Sunday) so a date's `getUTCDay()` finds its page; `DAYS_MON_FIRST` is the order shown in links. */
export const DAY_PAGES: DayPage[] = WEEKDAYS.map((name, weekday) => ({ slug: `${name.toLowerCase()}-predictions`, weekday, name }));
export const DAYS_MON_FIRST: DayPage[] = [1, 2, 3, 4, 5, 6, 0].map((w) => DAY_PAGES[w]);

export const LEGAL_PAGES = [
  { slug: 'about', title: 'About Premier Predictz' },
  { slug: 'disclaimer', title: 'Disclaimer' },
  { slug: 'terms', title: 'Terms & Conditions' },
  { slug: 'privacy', title: 'Privacy Policy' },
  { slug: 'responsible-gambling', title: 'Responsible Gambling' },
  { slug: 'contact', title: 'Contact Us' },
  { slug: 'advertise', title: 'Advertise With Us' },
] as const;

/** The next UTC calendar day (today included) that falls on `weekday`, as [start, end) ISO instants plus a readable date. */
export function nextWeekday(weekday: number, now = new Date()) {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const ahead = (weekday - now.getUTCDay() + 7) % 7;
  const from = new Date(start + ahead * 86_400_000), to = new Date(from.getTime() + 86_400_000);
  const label = from.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return { from: from.toISOString(), to: to.toISOString(), label, isToday: ahead === 0 };
}
