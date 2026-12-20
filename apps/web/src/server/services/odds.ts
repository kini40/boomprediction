import { ahead, chunks, col, DAY, iso, list, query, run } from '../db';
import { fbPaged, requestsRemaining } from '../lib/footballApi';
import { ODDS_BETS, summariseOdds, type MatchOdds } from '../lib/odds';

const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
/** One fixture's worth of odds is ~1/10 of a page; a day never has more than a few hundred pages per bet. */
const MAX_PAGES = 150;

/**
 * Pre-match odds from API-Football for one date, or one competition's season, keyed by provider fixture id.
 * Without a `bet` the provider answers every bet type in the same pages (10 fixtures a page, as it does for a single bet type), so
 * one pass costs the same as asking for one bet type and nine times less than asking for each. Only the bet types we price are
 * kept. Pass `bets` to ask for particular types, one pass each.
 */
export async function fetchOdds(
  filter: { date: string } | { league: number; season: number },
  bets?: readonly number[],
): Promise<Map<number, MatchOdds>> {
  const books = new Map<number, Map<number, { id: number; name: string; bets: any[] }>>();
  const wanted = new Set<number>(bets ?? ODDS_BETS);
  for (const bet of bets ?? [undefined]) {
    for (let page = 1; ; page++) {
      const { items, pages } = await fbPaged<any>('/odds', { ...filter, bet, page, timezone: 'UTC' });
      for (const r of items) {
        const fx = r.fixture?.id as number | undefined;
        if (!fx) continue;
        const perBook = books.get(fx) ?? books.set(fx, new Map()).get(fx)!;
        for (const b of r.bookmakers ?? []) {
          const entry = perBook.get(b.id) ?? perBook.set(b.id, { id: b.id, name: b.name, bets: [] }).get(b.id)!;
          entry.bets.push(...(b.bets ?? []).filter((x: any) => wanted.has(x.id)));
        }
      }
      if (page >= pages || page >= MAX_PAGES) break;
    }
  }
  const out = new Map<number, MatchOdds>();
  for (const [fx, perBook] of books) {
    const summary = summariseOdds([...perBook.values()]);
    if (Object.keys(summary).length) out.set(fx, summary);
  }
  return out;
}

/**
 * Refreshes the bookmaker odds of upcoming predicted matches: the next 48 hours by date (every competition), and the
 * longer look-ahead of the curated competitions by competition. Returns how many matches got odds.
 */
export async function syncOdds(
  errors: string[], opts: { season: number; curated: number[] },
): Promise<number> {
  const targets = await query<{ id: string; ext_id: number; kickoff_at: string; league_ext: number }>(
    `SELECT m.id, m.ext_id, m.kickoff_at, l.ext_id AS league_ext
       FROM matches m JOIN leagues l ON l.id = m.league_id
      WHERE m.ext_id IS NOT NULL AND m.status = 'upcoming' AND m.analysis_status = 'picked'
        AND m.kickoff_at > ? AND m.kickoff_at < ?`, [iso(), ahead(8 * DAY)]);
  if (!targets.length) return 0;
  if ((requestsRemaining() ?? Infinity) < 1500) { errors.push('Skipped odds: daily request budget low'); return 0; }

  const horizon = Date.now() + 2 * DAY;
  const dates = new Set<string>();
  const leagues = new Set<number>();
  for (const t of targets) {
    const at = new Date(t.kickoff_at).getTime();
    if (at < horizon) dates.add(isoDay(at));
    else if (opts.curated.includes(t.league_ext)) leagues.add(t.league_ext);
  }

  const odds = new Map<number, MatchOdds>();
  const jobs: [string, { date: string } | { league: number; season: number }][] = [
    ...[...dates].map((d) => [`odds ${d}`, { date: d }] as [string, { date: string }]),
    ...[...leagues].map((l) => [`odds league ${l}`, { league: l, season: opts.season }] as [string, { league: number; season: number }]),
  ];
  for (const [label, filter] of jobs) {
    try { for (const [fx, o] of await fetchOdds(filter)) odds.set(fx, o); }
    catch (e) { errors.push(`${label}: ${(e as Error).message}`); }
  }

  const found = targets.flatMap((t) => (odds.has(t.ext_id) ? [[t.id, odds.get(t.ext_id)!] as const] : []));
  await storeOddsFor(found);
  return found.length;
}

/** Saves the odds of many matches in as few queries as possible. */
export async function storeOddsFor(entries: (readonly [matchId: string, odds: MatchOdds])[]): Promise<void> {
  const rows = entries.flatMap(([matchId, odds]) => Object.entries(odds).flatMap(([market, q]) => {
    const best = Math.round(q!.best * 100) / 100, implied = Math.round(q!.implied * 10) / 10;
    return best > 1 && implied > 0 && implied < 100 ? [[matchId, market, best, q!.bookmaker, implied, q!.books]] : [];
  }));
  for (const part of chunks(rows, 2000)) {
    // First the history: only markets whose price or consensus differs from what is stored now.
    await run(
      `INSERT INTO odds_history (match_id, market, odds, implied, books, captured_at)
       SELECT j.match_id, j.market, j.odds, j.implied, j.books, ?1
         FROM (SELECT ${col(0)} AS match_id, ${col(1)} AS market, ${col(2)} AS odds, ${col(4)} AS implied, ${col(5)} AS books
                 FROM json_each(?2)) AS j
         LEFT JOIN match_odds o ON o.match_id = j.match_id AND o.market = j.market
        WHERE o.match_id IS NULL OR o.odds <> j.odds OR o.implied <> j.implied
       ON CONFLICT DO NOTHING`, [iso(), list(part)]);
    await run(
      `INSERT INTO match_odds (match_id, market, odds, bookmaker, implied, books, updated_at)
       SELECT ${[0, 1, 2, 3, 4, 5].map(col).join(', ')}, ? FROM json_each(?) WHERE true
       ON CONFLICT (match_id, market) DO UPDATE
         SET odds = excluded.odds, bookmaker = excluded.bookmaker, implied = excluded.implied,
             books = excluded.books, updated_at = excluded.updated_at`,
      [iso(), list(part)]);
  }
}

export const storeOdds = (matchId: string, odds: MatchOdds) => storeOddsFor([[matchId, odds]]);
