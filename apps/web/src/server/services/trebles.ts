/**
 * Weekend trebles: for the coming Saturday and Sunday, three football matches on one market (and one competition when
 * there are enough), each at its bookmaker price. Every leg is a pick the model already rates; the treble only chooses
 * the three most confident ones in the market where that gives the best joint chance. Legs priced under 1.40 are left out,
 * otherwise every treble would be three short-priced double chances at about 2.0. Picking by the biggest gap between the model
 * and the bookmakers is avoided on purpose: that is where the model is most likely to be the one that is wrong.
 *
 * The automatic pick is not stored. An admin can replace it for any weekend day with a card of their own (two legs for a double,
 * three for a treble, any match that day, any market, their own price) or hide that day's card; those are kept in `treble_cards`.
 */
import { z } from 'zod';
import { iso, query, run } from '../db';
import { badRequest, notFound } from '../lib/errors';
import { MARKET_LABELS, MARKETS, type Market } from '../lib/markets';
import { listMatches, type MatchDTO } from './matches';

export interface TrebleLeg {
  matchId: string; home: string; away: string; kickoffAt: string; league: string;
  /** The model's confidence in that market, or null when the model made no prediction for it (a leg an admin chose by hand). */
  market: Market; label: string; confidence: number | null; price: number;
}
export interface Treble {
  id: 'saturday' | 'sunday';
  day: string;
  /** "Premier League" when all three legs are in one competition, else null. */
  league: string | null;
  /** Short market name: "BTTS", "Over 2.5 Goals", "Double Chance", or "Mixed" when the legs differ. */
  market: string;
  /** An admin's own headline for the card, shown instead of "<market> Multiple". */
  title: string | null;
  /** True for a card an admin built, false for the automatic pick. */
  custom: boolean;
  kickoffAt: string;
  /** Three legs for a treble, two for a double. */
  legs: TrebleLeg[];
  /** The prices multiplied. */
  odds: number;
  /** The confidences multiplied, in percent: the model's chance that every leg comes in. Null when a leg has no model confidence. */
  chance: number | null;
}

/** Markets that read as one kind of bet are grouped, so "double chance" can mix 1X and X2 legs. */
const FAMILY: Partial<Record<Market, { key: string; name: string }>> = {
  btts_yes: { key: 'btts', name: 'BTTS' }, btts_no: { key: 'bttsno', name: 'BTTS No' },
  over_1_5: { key: 'o15', name: 'Over 1.5 Goals' }, over_2_5: { key: 'o25', name: 'Over 2.5 Goals' }, over_3_5: { key: 'o35', name: 'Over 3.5 Goals' },
  under_2_5: { key: 'u25', name: 'Under 2.5 Goals' }, under_3_5: { key: 'u35', name: 'Under 3.5 Goals' },
  home_or_draw: { key: 'dc', name: 'Double Chance' }, away_or_draw: { key: 'dc', name: 'Double Chance' }, home_or_away: { key: 'dc', name: 'Double Chance' },
  home_win: { key: 'win', name: 'Win' }, away_win: { key: 'win', name: 'Win' },
};

const MIN_CONFIDENCE = 60;
/** Prices below this are not worth a leg; the bookmakers must not rate the pick far below the model either. */
const MIN_PRICE = 1.4;
const MIN_EDGE = -3;
/** A competition-specific treble is preferred while its joint chance is at least this share of the best treble anywhere. */
const LEAGUE_PREFERENCE = 0.8;
const LEGS = 3;

interface Candidate extends Omit<TrebleLeg, 'confidence'> { confidence: number; leagueSlug: string; family: string; familyName: string }

function candidates(matches: MatchDTO[]): Candidate[] {
  const out: Candidate[] = [];
  for (const m of matches) {
    if (m.status !== 'upcoming' || m.clock === 'Postponed') continue;
    const best = new Map<string, Candidate>();
    for (const k of m.markets) {
      const fam = FAMILY[k.market];
      if (!fam || !k.odds || k.confidence < MIN_CONFIDENCE || k.odds.price < MIN_PRICE || k.odds.edge < MIN_EDGE) continue;
      const c: Candidate = {
        matchId: m.id, home: m.home.name, away: m.away.name, kickoffAt: m.kickoffAt, league: m.league.name, leagueSlug: m.league.slug,
        market: k.market, label: MARKET_LABELS[k.market], confidence: k.confidence, price: k.odds.price, family: fam.key, familyName: fam.name,
      };
      const had = best.get(fam.key);
      if (!had || c.confidence > had.confidence) best.set(fam.key, c); // one leg per match in a family
    }
    out.push(...best.values());
  }
  return out;
}

const chanceOf = (legs: { confidence: number }[]) => legs.reduce((p, l) => p * l.confidence / 100, 1);

/** The three most confident legs of a group, or null when it has fewer than three matches. `score` is the joint chance. */
function topThree(group: Candidate[]) {
  if (group.length < LEGS) return null;
  const legs = [...group].sort((a, b) => b.confidence - a.confidence || a.kickoffAt.localeCompare(b.kickoffAt)).slice(0, LEGS);
  return { legs, score: chanceOf(legs) };
}

/** Builds the treble for one day's matches, or null when no market has three priced picks. Pure: no database. */
export function pickTreble(matches: MatchDTO[], id: 'saturday' | 'sunday', day: string): Treble | null {
  const all = candidates(matches);
  const wide = new Map<string, Candidate[]>(), narrow = new Map<string, Candidate[]>();
  for (const c of all) {
    (wide.get(c.family) ?? wide.set(c.family, []).get(c.family)!).push(c);
    const k = `${c.leagueSlug}|${c.family}`;
    (narrow.get(k) ?? narrow.set(k, []).get(k)!).push(c);
  }
  const best = (groups: Map<string, Candidate[]>) =>
    [...groups.values()].map(topThree).filter((t): t is NonNullable<ReturnType<typeof topThree>> => t !== null).sort((a, b) => b.score - a.score)[0] ?? null;
  const anywhere = best(wide), inLeague = best(narrow);
  const chosen = inLeague && anywhere && inLeague.score >= anywhere.score * LEAGUE_PREFERENCE ? inLeague : anywhere;
  if (!chosen) return null;

  const legs = [...chosen.legs].sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt));
  const sameLeague = legs.every((l) => l.leagueSlug === legs[0].leagueSlug);
  return {
    id, day,
    league: sameLeague ? legs[0].league : null,
    market: legs[0].familyName,
    title: null, custom: false,
    kickoffAt: legs[0].kickoffAt,
    legs: legs.map(({ leagueSlug: _s, family: _f, familyName: _n, ...leg }) => leg),
    odds: Math.round(legs.reduce((p, l) => p * l.price, 1) * 100) / 100,
    chance: Math.round(chanceOf(legs) * 1000) / 10,
  };
}


// ------------------------------------------------------------------ weekend days

const DAY_MS = 86_400_000;
export type WeekendId = 'saturday' | 'sunday';
export interface WeekendDay {
  id: WeekendId;
  /** "Saturday" or "Sunday". */
  day: string;
  /** The UTC date, "2026-12-19". */
  date: string;
  /** [from, to) as instants: the whole UTC day. */
  from: string;
  to: string;
}
const WEEKDAYS = [{ id: 'saturday', day: 'Saturday', weekday: 6 }, { id: 'sunday', day: 'Sunday', weekday: 0 }] as const;

/** The next UTC day (today included) that falls on a weekday, `weeksAhead` weeks later when asked. */
function windowFor(weekday: number, now: Date, weeksAhead = 0) {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const from = start + ((weekday - now.getUTCDay() + 7) % 7) * DAY_MS + weeksAhead * 7 * DAY_MS;
  return { from: new Date(from).toISOString(), to: new Date(from + DAY_MS).toISOString() };
}

/** This coming Saturday and Sunday (today counts), or the ones `weeksAhead` weeks after them. */
export function weekendDays(now = new Date(), weeksAhead = 0): WeekendDay[] {
  return WEEKDAYS.map((d) => {
    const w = windowFor(d.weekday, now, weeksAhead);
    return { id: d.id, day: d.day, date: w.from.slice(0, 10), ...w };
  });
}

/** The weekend day a date is, or null when it is not a Saturday or Sunday. */
export function weekendDayOf(date: string): WeekendDay | null {
  const t = Date.parse(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== date) return null;
  const d = WEEKDAYS.find((x) => x.weekday === new Date(t).getUTCDay());
  return d ? { id: d.id, day: d.day, date, from: new Date(t).toISOString(), to: new Date(t + DAY_MS).toISOString() } : null;
}

// ------------------------------------------------------------------ cards an admin set

export interface CustomLeg { matchId: string; market: Market; price: number }
export type StoredCard = { mode: 'hidden' } | { mode: 'custom'; title: string | null; legs: CustomLeg[] };

const legSchema = z.object({
  matchId: z.string().uuid('Pick a match for every leg'),
  market: z.enum(MARKETS, { message: 'Pick a market for every leg' }),
  price: z.number({ message: 'Every leg needs a price' }).min(1.01, 'A price must be above 1.00').max(1000, 'That price looks too high'),
});
export const cardInput = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('hidden') }),
  z.object({
    mode: z.literal('custom'),
    title: z.string().trim().max(80).nullable().optional(),
    legs: z.array(legSchema).min(2, 'A double needs two legs and a treble three').max(3, 'At most three legs: a treble'),
  }),
]);

async function storedCards(dates: string[]): Promise<Map<string, StoredCard>> {
  const rows = await query<{ day: string; mode: 'custom' | 'hidden'; title: string | null; legs: string }>(
    'SELECT day, mode, title, legs FROM treble_cards WHERE day IN (SELECT value FROM json_each(?))', [JSON.stringify(dates)]);
  return new Map(rows.map((r) => [r.day, r.mode === 'hidden'
    ? { mode: 'hidden' as const }
    : { mode: 'custom' as const, title: r.title, legs: JSON.parse(r.legs) as CustomLeg[] }]));
}

/** The card as visitors see it, built from an admin's legs at today's details of each match. Null when a match has gone. */
async function customTreble(card: Extract<StoredCard, { mode: 'custom' }>, d: WeekendDay): Promise<Treble | null> {
  const { items } = await listMatches({ ids: card.legs.map((l) => l.matchId), limit: 10 });
  const byId = new Map(items.map((m) => [m.id, m]));
  const legs: TrebleLeg[] = [];
  for (const l of card.legs) {
    const m = byId.get(l.matchId);
    if (!m) return null;
    legs.push({
      matchId: m.id, home: m.home.name, away: m.away.name, kickoffAt: m.kickoffAt, league: m.league.name,
      market: l.market, label: MARKET_LABELS[l.market], confidence: m.markets.find((k) => k.market === l.market)?.confidence ?? null, price: l.price,
    });
  }
  legs.sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt));
  const sameLeague = legs.every((l) => l.league === legs[0].league);
  const families = new Set(legs.map((l) => FAMILY[l.market]?.key ?? l.market));
  const market = families.size > 1 ? 'Mixed' : FAMILY[legs[0].market]?.name ?? legs[0].label;
  const known = legs.every((l) => l.confidence != null);
  return {
    id: d.id, day: d.day, league: sameLeague ? legs[0].league : null, market, title: card.title || null, custom: true,
    kickoffAt: legs[0].kickoffAt, legs,
    odds: Math.round(legs.reduce((p, l) => p * l.price, 1) * 100) / 100,
    chance: known ? Math.round(chanceOf(legs as { confidence: number }[]) * 1000) / 10 : null,
  };
}

const autoCache = new Map<string, { at: number; value: Treble | null }>();
async function automatic(d: WeekendDay, now: Date): Promise<Treble | null> {
  const hit = autoCache.get(d.date);
  if (hit && now.getTime() - hit.at < 5 * 60_000) return hit.value;
  const { items } = await listMatches({ sport: 'football', status: 'upcoming', from: d.from, to: d.to, order: 'picks', limit: 200 });
  const value = pickTreble(items, d.id, d.day);
  autoCache.set(d.date, { at: now.getTime(), value });
  return value;
}

/** What the home page shows: for each of the coming Saturday and Sunday, the admin's card, nothing if they hid it, else the automatic pick. */
export async function weekendTrebles(now = new Date()): Promise<Treble[]> {
  const days = weekendDays(now);
  const cards = await storedCards(days.map((d) => d.date));
  const made = await Promise.all(days.map((d) => {
    const card = cards.get(d.date);
    if (card?.mode === 'hidden') return null;
    return card?.mode === 'custom' ? customTreble(card, d) : automatic(d, now);
  }));
  return made.filter((t): t is Treble => t !== null).sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt));
}

// ------------------------------------------------------------------ what the admin screen needs

export interface AdminLeg {
  matchId: string; market: Market; price: number; label: string; home: string; away: string; kickoffAt: string; league: string;
  confidence: number | null; /** The best price the bookmakers offer now, to compare with the admin's. */ livePrice: number | null;
}
export interface AdminDay {
  date: string; id: WeekendId; day: string;
  mode: 'auto' | 'custom' | 'hidden';
  title: string | null;
  /** The admin's legs, when the card is custom. `missing` is true when a match has been deleted since. */
  legs: AdminLeg[]; missing: boolean;
  /** What the automatic pick would be (or is). */
  auto: Treble | null;
}

const toAdminLeg = (l: CustomLeg, m: MatchDTO): AdminLeg => {
  const k = m.markets.find((x) => x.market === l.market);
  return {
    matchId: m.id, market: l.market, price: l.price, label: MARKET_LABELS[l.market], home: m.home.name, away: m.away.name,
    kickoffAt: m.kickoffAt, league: m.league.name, confidence: k?.confidence ?? null, livePrice: k?.odds?.price ?? null,
  };
};

/** The coming weekend days (about `weeks` weekends), by date, each with its mode, the admin's legs and the automatic pick. */
export async function adminTrebles(now = new Date(), weeks = 3): Promise<AdminDay[]> {
  // On a Sunday the "next Saturday" is a week away, so ask for one weekend more, then sort by date and keep the first few.
  const seen = new Map(Array.from({ length: weeks + 1 }, (_, w) => weekendDays(now, w)).flat().map((d) => [d.date, d]));
  const days = [...seen.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(0, weeks * 2);
  const cards = await storedCards(days.map((d) => d.date));
  return Promise.all(days.map(async (d): Promise<AdminDay> => {
    const card = cards.get(d.date);
    const auto = await automatic(d, now);
    if (card?.mode !== 'custom') return { date: d.date, id: d.id, day: d.day, mode: card ? 'hidden' : 'auto', title: null, legs: [], missing: false, auto };
    const { items } = await listMatches({ ids: card.legs.map((l) => l.matchId), limit: 10 });
    const byId = new Map(items.map((m) => [m.id, m]));
    const legs = card.legs.flatMap((l) => { const m = byId.get(l.matchId); return m ? [toAdminLeg(l, m)] : []; });
    return { date: d.date, id: d.id, day: d.day, mode: 'custom', title: card.title, legs, missing: legs.length < card.legs.length, auto };
  }));
}

export interface DayMatch {
  id: string; home: string; away: string; league: string; kickoffAt: string; status: string;
  /** What the model rates and the bookmakers price, to pre-fill a leg. */
  markets: { market: Market; label: string; confidence: number; price: number | null }[];
}
/** The football matches kicking off on a weekend day, for the admin to build a card from. */
export async function dayMatches(date: string): Promise<DayMatch[]> {
  const d = weekendDayOf(date);
  if (!d) throw badRequest('That date is not a Saturday or Sunday', 'NOT_WEEKEND');
  const { items } = await listMatches({ sport: 'football', from: d.from, to: d.to, order: 'league', limit: 300 });
  return items.map((m) => ({
    id: m.id, home: m.home.name, away: m.away.name, league: m.league.name, kickoffAt: m.kickoffAt, status: m.status,
    markets: m.markets.map((k) => ({ market: k.market, label: k.label, confidence: k.confidence, price: k.odds?.price ?? null })),
  }));
}

/** Saves a weekend day's card: the admin's own legs, or "hidden". Throws a 400 with a plain reason when the legs do not fit that day. */
export async function saveCard(date: string, body: unknown, userId: string | null, now = new Date()): Promise<void> {
  const d = weekendDayOf(date);
  if (!d) throw badRequest('That date is not a Saturday or Sunday', 'NOT_WEEKEND');
  if (d.to <= now.toISOString()) throw badRequest('That day is over', 'PAST_DAY');
  if (Date.parse(d.from) - now.getTime() > 60 * DAY_MS) throw badRequest('That is too far ahead', 'TOO_FAR');
  const parsed = cardInput.safeParse(body);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Check the legs', 'INVALID_CARD');
  const input = parsed.data;
  if (input.mode === 'hidden') {
    await run(`INSERT INTO treble_cards (day, mode, title, legs, updated_by, updated_at) VALUES (?1,'hidden',NULL,'[]',?2,?3)
               ON CONFLICT (day) DO UPDATE SET mode='hidden', title=NULL, legs='[]', updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
      [date, userId, iso()]);
    return;
  }
  if (new Set(input.legs.map((l) => l.matchId)).size !== input.legs.length) throw badRequest('Each leg must be a different match', 'DUPLICATE_MATCH');
  const { items } = await listMatches({ ids: input.legs.map((l) => l.matchId), limit: 10 });
  const byId = new Map(items.map((m) => [m.id, m]));
  for (const l of input.legs) {
    const m = byId.get(l.matchId);
    if (!m) throw notFound('One of the matches no longer exists');
    if (m.sport !== 'football') throw badRequest('Only football matches can go in a treble or double', 'NOT_FOOTBALL');
    if (m.kickoffAt < d.from || m.kickoffAt >= d.to) {
      throw badRequest(`${m.home.name} v ${m.away.name} does not kick off on ${d.day} ${date}`, 'WRONG_DAY');
    }
  }
  await run(`INSERT INTO treble_cards (day, mode, title, legs, updated_by, updated_at) VALUES (?1,'custom',?2,?3,?4,?5)
             ON CONFLICT (day) DO UPDATE SET mode='custom', title=excluded.title, legs=excluded.legs, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [date, input.title || null, JSON.stringify(input.legs), userId, iso()]);
}

/** Goes back to the automatic pick for a day. */
export async function clearCard(date: string): Promise<void> {
  if (!weekendDayOf(date)) throw badRequest('That date is not a Saturday or Sunday', 'NOT_WEEKEND');
  await run('DELETE FROM treble_cards WHERE day = ?', [date]);
}

/** Forgets the stored automatic picks (tests, and a manual refresh). */
export function resetTrebleCache(): void { autoCache.clear(); }
