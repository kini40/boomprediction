/**
 * Which competitions Premier Predictz publishes predictions for.
 *
 * A prediction is only as good as the history behind it. Lower divisions, youth, reserve and women's leagues, regional
 * groups and small-country competitions have few results, thin statistics and no bookmaker depth, so the model cannot
 * rate their teams reliably. Everything not listed here is ignored: its fixtures are not stored, its history is not
 * downloaded and no tip is made. A competition that appears on the provider later stays off until it is added here.
 *
 * Ids are the provider's league ids; the text is only there so a person can check the list. `scripts/leagues-check.ts`
 * compares every entry with what the provider reports.
 */

/** Domestic leagues. These also need MIN_LEAGUE_HISTORY finished matches on file before any tip is made. */
export const DOMESTIC_LEAGUES: ReadonlyArray<readonly [number, string]> = [
  // Top five and the second tiers people follow most closely
  [39, 'Premier League (England)'], [40, 'Championship (England)'], [41, 'League One (England)'], [42, 'League Two (England)'],
  [140, 'La Liga (Spain)'], [141, 'Segunda División (Spain)'],
  [135, 'Serie A (Italy)'], [136, 'Serie B (Italy)'],
  [78, 'Bundesliga (Germany)'], [79, '2. Bundesliga (Germany)'],
  [61, 'Ligue 1 (France)'], [62, 'Ligue 2 (France)'],
  // Other European top flights
  [88, 'Eredivisie (Netherlands)'], [94, 'Primeira Liga (Portugal)'], [144, 'Pro League (Belgium)'], [203, 'Süper Lig (Turkey)'],
  [179, 'Premiership (Scotland)'], [218, 'Bundesliga (Austria)'], [207, 'Super League (Switzerland)'], [197, 'Super League 1 (Greece)'],
  [106, 'Ekstraklasa (Poland)'], [345, 'Czech Liga (Czech Republic)'], [271, 'NB I (Hungary)'], [283, 'Liga I (Romania)'],
  [286, 'Super Liga (Serbia)'], [172, 'First League (Bulgaria)'],
  [235, 'Premier League (Russia)'], [119, 'Superliga (Denmark)'], [103, 'Eliteserien (Norway)'], [113, 'Allsvenskan (Sweden)'],
  [244, 'Veikkausliiga (Finland)'], [164, 'Úrvalsdeild (Iceland)'], [357, 'Premier Division (Ireland)'],
  [408, 'Premiership (Northern Ireland)'], [110, 'Premier League (Wales)'],
  [373, 'PrvaLiga (Slovenia)'], [383, "Ligat Ha'al (Israel)"], [327, 'Erovnuli Liga (Georgia)'],
  [315, 'Premijer Liga (Bosnia)'], [310, 'Superliga (Albania)'],
  // Americas
  [253, 'Major League Soccer (USA)'], [262, 'Liga MX (Mexico)'], [71, 'Serie A (Brazil)'], [128, 'Liga Profesional (Argentina)'],
  [239, 'Primera A (Colombia)'], [265, 'Primera División (Chile)'], [242, 'Liga Pro (Ecuador)'], [281, 'Primera División (Peru)'],
  [268, 'Primera División (Uruguay)'], [250, 'Primera División (Paraguay)'],
  // Asia and Oceania
  [98, 'J1 League (Japan)'], [292, 'K League 1 (South Korea)'], [169, 'Super League (China)'], [307, 'Pro League (Saudi Arabia)'],
  [305, 'Stars League (Qatar)'], [290, 'Persian Gulf Pro League (Iran)'], [188, 'A-League (Australia)'],
  [340, 'V.League 1 (Vietnam)'], [274, 'Liga 1 (Indonesia)'], [323, 'Indian Super League (India)'],
  // Africa
  [288, 'Premier Soccer League (South Africa)'], [233, 'Premier League (Egypt)'],
  [202, 'Ligue 1 (Tunisia)'], [186, 'Ligue 1 (Algeria)'], [399, 'NPFL (Nigeria)'],
];

/**
 * Taken off on 2026-12-19 because their tips kept missing. Over the 180 days to then, these seven won 36 of 65 settled tips (55%) while
 * claiming about 74%: Thailand 6/12, Morocco 6/11, Cyprus 6/10, Ukraine 6/10, Croatia 5/9, UAE 4/7, Slovakia 3/6. Their stored matches that
 * are not settled tips are cleared by the daily clean-up; their old results stay as the record. A European or continental cup tie of one of
 * their clubs is rated from the provider's form figures instead of our own ratings. To bring one back, add it to DOMESTIC_LEAGUES again.
 * (The worst of 71 leagues will always look bad by chance to some degree, so this is a judgement as much as a measurement.)
 */
export const RETIRED_LEAGUES: ReadonlyArray<readonly [number, string]> = [
  [296, 'Thai League 1 (Thailand)'], [200, 'Botola Pro (Morocco)'], [318, '1. Division (Cyprus)'], [333, 'Premier League (Ukraine)'],
  [210, 'HNL (Croatia)'], [301, 'Pro League (UAE)'], [332, 'Super Liga (Slovakia)'],
];

/** Cups and international competitions. Their teams are rated from their domestic results, so no history minimum of their own. */
export const CUPS_AND_INTERNATIONAL: ReadonlyArray<readonly [number, string]> = [
  [2, 'UEFA Champions League'], [3, 'UEFA Europa League'], [848, 'UEFA Europa Conference League'],
  [13, 'Copa Libertadores'], [11, 'Copa Sudamericana'], [17, 'AFC Champions League Elite'], [12, 'CAF Champions League'],
  [16, 'CONCACAF Champions Cup'], [15, 'FIFA Club World Cup'],
  [1, 'World Cup'], [4, 'Euro Championship'], [5, 'UEFA Nations League'], [6, 'Africa Cup of Nations'], [7, 'Asian Cup'],
  [9, 'Copa America'], [22, 'Gold Cup'], [10, 'Friendlies (national teams)'],
  [32, 'World Cup qualification: Europe'], [29, 'World Cup qualification: Africa'], [30, 'World Cup qualification: Asia'],
  [31, 'World Cup qualification: CONCACAF'], [33, 'World Cup qualification: Oceania'], [34, 'World Cup qualification: South America'],
  [960, 'Euro Championship qualification'],
  [45, 'FA Cup'], [48, 'EFL Cup'], [143, 'Copa del Rey'], [137, 'Coppa Italia'], [81, 'DFB Pokal'], [66, 'Coupe de France'],
];

/** Fewest finished matches on file for a domestic league before the model will rate it (about a season and a half of a 12-team league). */
export const MIN_LEAGUE_HISTORY = 150;

const DOMESTIC = new Set(DOMESTIC_LEAGUES.map(([id]) => id));
const ALL = new Set([...DOMESTIC, ...CUPS_AND_INTERNATIONAL.map(([id]) => id)]);

/** Every provider league id we publish for (for SQL `= ANY(...)`). */
export const PUBLISHED_LEAGUE_IDS: number[] = [...ALL];

export const isPublishedLeague = (extId: number | null | undefined): boolean => extId != null && ALL.has(extId);

/** True when the competition has enough finished matches on file to be modelled (cups and internationals always do). */
export const hasEnoughHistory = (extId: number, resultsOnFile: number): boolean =>
  !DOMESTIC.has(extId) || resultsOnFile >= MIN_LEAGUE_HISTORY;
