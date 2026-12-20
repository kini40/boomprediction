/**
 * The accumulator the AI builds on request ("give me 5 odds", "pick 4 games for tomorrow"). The choosing is plain code so the
 * figures are always real: only priced picks the model already rates, one selection per match, the combined price worked out
 * from the bookmakers' prices. The assistant then researches the chosen games with its other tools, may ask for a swap, and
 * explains each pick; it never chooses a fixture or a price itself.
 *
 * Ranking uses a blend of the model's confidence and the bookmakers' own probability. The bookmakers' prices have so far been
 * at least as accurate as the model, so leaning on both is the more honest estimate of whether a leg comes in.
 */
import { list, query } from '../db';
import { MARKET_LABELS, type Market } from '../lib/markets';
import { getInsights } from './insights';
import { listMatches, type MatchDTO } from './matches';

export interface AccLeg {
  matchId: string; home: string; away: string; league: string; kickoffAt: string;
  market: Market; label: string; confidence: number; price: number; bookmaker: string; bookmakersPct: number; edge: number;
}
export interface Accumulator {
  legs: AccLeg[];
  /** The legs' best prices multiplied. */
  odds: number;
  /** The model's chance that every leg comes in, in percent. */
  chance: number;
  /** The same from the bookmakers' probabilities, in percent. */
  bookmakersChance: number;
  /** The odds asked for, when the user named one. */
  target: number | null;
  /** false when the combined odds could not reach the target with the picks on offer: the closest one is returned instead. */
  reached: boolean;
}
export interface PickOptions {
  targetOdds?: number;
  /** An exact number of selections. */
  legs?: number;
  minLegs?: number;
  maxLegs?: number;
  minConfidence?: number;
  minPrice?: number;
  excludeMatchIds?: string[];
  market?: Market;
}

export const MIN_CONFIDENCE = 55;
/** A leg priced below this adds almost nothing to the odds and only adds a way to lose. */
export const MIN_PRICE = 1.2;
/** The model rating a pick this far above the bookmakers is where it is most likely the one that is wrong. */
const BIG_GAP = 15;
export const MAX_LEGS = 12;
const PER_MATCH = 3;
const POOL = 70;
/** Combined odds may land this far under (rounding) or over the target. */
const UNDER = 0.985;
const OVER = 1.25;
/** Prices are searched on a log scale in steps of 0.25%, so even twelve legs drift by far less than the allowed margin. */
const STEP = 0.0025;

interface Cand extends AccLeg { p: number; bucket: number; logP: number }

function candidates(matches: MatchDTO[], o: PickOptions): Cand[][] {
  const minConf = o.minConfidence ?? MIN_CONFIDENCE, minPrice = o.minPrice ?? MIN_PRICE;
  const skip = new Set(o.excludeMatchIds ?? []);
  const groups: Cand[][] = [];
  for (const m of matches) {
    if (m.status !== 'upcoming' || m.clock === 'Postponed' || skip.has(m.id)) continue;
    const found: Cand[] = [];
    for (const k of m.markets) {
      if (!k.odds || (o.market && k.market !== o.market)) continue;
      if (k.confidence < minConf || k.odds.price < minPrice || k.odds.edge >= BIG_GAP) continue;
      const p = (k.confidence + k.odds.implied) / 200;
      found.push({
        matchId: m.id, home: m.home.name, away: m.away.name, league: m.league.name, kickoffAt: m.kickoffAt,
        market: k.market, label: MARKET_LABELS[k.market], confidence: k.confidence, price: k.odds.price, bookmaker: k.odds.bookmaker,
        bookmakersPct: Math.round(k.odds.implied), edge: Math.round(k.odds.edge),
        p, logP: Math.log(p), bucket: Math.max(1, Math.round(Math.log(k.odds.price) / STEP)),
      });
    }
    if (found.length) groups.push(found.sort((a, b) => b.p - a.p).slice(0, PER_MATCH));
  }
  return groups.sort((a, b) => b[0].p - a[0].p).slice(0, POOL);
}

const round = (x: number, dp: number) => Math.round(x * 10 ** dp) / 10 ** dp;
const strip = ({ p: _p, bucket: _b, logP: _l, ...leg }: Cand): AccLeg => leg;

function finish(chosen: Cand[], target: number | null, reached: boolean): Accumulator {
  const legs = [...chosen].sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt)).map(strip);
  return {
    legs, target, reached,
    odds: round(legs.reduce((x, l) => x * l.price, 1), 2),
    chance: round(legs.reduce((x, l) => x * l.confidence / 100, 1) * 100, 1),
    bookmakersChance: round(legs.reduce((x, l) => x * l.bookmakersPct / 100, 1) * 100, 1),
  };
}

interface Node { score: number; cand: Cand | null; prev: Node | null }
const unwind = (n: Node | null): Cand[] => { const out: Cand[] = []; for (; n?.cand; n = n.prev) out.push(n.cand); return out; };

/**
 * The combination (at most one selection per match) whose combined price reaches `target` with the best joint chance.
 * Pure: no database. Returns null when there is nothing to choose from. When the target cannot be reached it returns the
 * highest combined price available instead, marked `reached: false`.
 */
export function pickAccumulator(matches: MatchDTO[], o: PickOptions): Accumulator | null {
  const groups = candidates(matches, o);
  if (!groups.length) return null;
  const target = o.targetOdds && o.targetOdds > 1 ? o.targetOdds : null;
  const exact = o.legs ? Math.min(o.legs, MAX_LEGS) : null;

  // A number of selections and no odds: simply the most likely ones.
  if (!target) {
    const n = exact ?? 3;
    return finish(groups.map((g) => g[0]).slice(0, n), null, groups.length >= n);
  }

  // Big odds need more selections: 8 by default, more once the target is well past what 8 priced picks can make.
  const maxLegs = Math.min(exact ?? o.maxLegs ?? (target > 150 ? MAX_LEGS : target > 40 ? 10 : 8), MAX_LEGS);
  const minLegs = Math.min(exact ?? o.minLegs ?? (target < 2.2 ? 1 : 2), maxLegs);
  const maxB = Math.ceil(Math.log(target * OVER) / STEP);

  // Group knapsack: for each count of legs and each combined price (bucketed), the combination with the best joint chance.
  let table: (Node | null)[][] = Array.from({ length: maxLegs + 1 }, () => new Array<Node | null>(maxB + 1).fill(null));
  table[0][0] = { score: 0, cand: null, prev: null };
  for (const group of groups) {
    const next = table.map((row) => row.slice()); // taking nothing from this match stays possible
    for (let l = 0; l < maxLegs; l++) {
      for (let b = 0; b <= maxB; b++) {
        const node = table[l][b];
        if (!node) continue;
        for (const c of group) {
          const nb = b + c.bucket;
          if (nb > maxB) continue;
          const score = node.score + c.logP, cur = next[l + 1][nb];
          if (!cur || score > cur.score) next[l + 1][nb] = { score, cand: c, prev: node };
        }
      }
    }
    table = next;
  }

  let best: { chosen: Cand[]; odds: number; score: number } | null = null;
  let closest: { chosen: Cand[]; odds: number; score: number } | null = null;
  for (let l = minLegs; l <= maxLegs; l++) {
    for (let b = 0; b <= maxB; b++) {
      const node = table[l][b];
      if (!node) continue;
      const chosen = unwind(node);
      const odds = chosen.reduce((x, c) => x * c.price, 1);
      const here = { chosen, odds, score: node.score };
      if (odds >= target * UNDER && odds <= target * OVER) {
        // Best joint chance wins; between equals, the one nearer the target.
        if (!best || here.score > best.score + 1e-9 || (Math.abs(here.score - best.score) <= 1e-9 && odds < best.odds)) best = here;
      } else if (odds < target * UNDER && (!closest || odds > closest.odds)) closest = here;
    }
  }
  if (best) return finish(best.chosen, target, true);
  return closest ? finish(closest.chosen, target, false) : null;
}

// ---------------------------------------------------------------- the window

export type When = 'today' | 'tomorrow' | 'weekend' | 'next_3_days' | 'next_7_days';
const DAY_MS = 86_400_000;

/** [from, to) in UTC. "Today" runs from now to midnight; the weekend is Saturday and Sunday (what is left of them on the day). */
export function windowFor(when: When, now = new Date()): { from: string; to: string } {
  const t = now.getTime();
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const range = (from: number, to: number) => ({ from: new Date(from).toISOString(), to: new Date(to).toISOString() });
  switch (when) {
    case 'today': return range(t, midnight + DAY_MS);
    case 'tomorrow': return range(midnight + DAY_MS, midnight + 2 * DAY_MS);
    case 'next_3_days': return range(t, t + 3 * DAY_MS);
    case 'next_7_days': return range(t, t + 7 * DAY_MS);
    case 'weekend': {
      const dow = now.getUTCDay(); // 0 Sunday .. 6 Saturday
      const saturday = dow === 0 ? midnight - DAY_MS : midnight + ((6 - dow + 7) % 7) * DAY_MS;
      return range(Math.max(t, saturday), saturday + 2 * DAY_MS);
    }
  }
}
/** Windows tried, in order, when the user named no day. */
export const WIDENING: When[] = ['today', 'tomorrow', 'next_3_days'];

// ---------------------------------------------------------------- research notes for the chosen games

export interface LegNotes {
  matchId: string;
  home?: { form: string; goalsFor: number | null; goalsAgainst: number | null; over25: string; btts: string };
  away?: { form: string; goalsFor: number | null; goalsAgainst: number | null; over25: string; btts: string };
  headToHead?: string;
  playersOut: { home: string[]; away: string[] };
}

/** What the data says about each chosen game: recent form, scoring rates, head-to-head and who is listed as out. No downloads. */
export async function legNotes(legs: AccLeg[]): Promise<LegNotes[]> {
  const ids = legs.map((l) => l.matchId);
  const out = await query<{ match_id: string; side: 'home' | 'away'; player: string }>(
    `SELECT match_id, side, player FROM match_injuries WHERE kind = 'out' AND match_id IN (SELECT value FROM json_each(?))`, [list(ids)]);
  return Promise.all(legs.map(async (l) => {
    const ins = await getInsights(l.matchId, false).catch(() => null);
    const side = (t: NonNullable<typeof ins>['home']) => t && t.form.played > 0 ? {
      form: t.form.last5.join(''), goalsFor: t.form.goalsForAvg, goalsAgainst: t.form.goalsAgainstAvg,
      over25: `${t.form.over25} of ${t.form.played}`, btts: `${t.form.btts} of ${t.form.played}`,
    } : undefined;
    const h = ins?.h2h?.summary;
    return {
      matchId: l.matchId,
      home: ins ? side(ins.home) : undefined,
      away: ins ? side(ins.away) : undefined,
      headToHead: h && h.meetings > 0 ? `${h.meetings} meetings: ${l.home} ${h.homeWins}W, ${h.draws}D, ${l.away} ${h.awayWins}W${h.over25Pct != null ? `, over 2.5 in ${Math.round(h.over25Pct)}%` : ''}` : undefined,
      playersOut: {
        home: out.filter((r) => r.match_id === l.matchId && r.side === 'home').map((r) => r.player).slice(0, 6),
        away: out.filter((r) => r.match_id === l.matchId && r.side === 'away').map((r) => r.player).slice(0, 6),
      },
    };
  }));
}

// ---------------------------------------------------------------- one call for the assistant and the fallback

export interface BuildRequest extends PickOptions {
  /** A named day, or none to try today, then tomorrow, then the next three days. */
  when?: When;
  leagueSlug?: string;
}
export interface BuildResult { accumulator: Accumulator | null; window: When; considered: number; notes: LegNotes[] }

export async function buildAccumulator(req: BuildRequest, now = new Date()): Promise<BuildResult> {
  const tries: When[] = req.when ? [req.when] : WIDENING;
  let last: BuildResult = { accumulator: null, window: tries[0], considered: 0, notes: [] };
  for (const when of tries) {
    const { from, to } = windowFor(when, now);
    const pool = await listMatches({ status: 'upcoming', hasTip: true, order: 'picks', leagueSlug: req.leagueSlug, from, to, limit: 300 });
    const acc = pickAccumulator(pool.items, req);
    last = { accumulator: acc, window: when, considered: pool.total, notes: [] };
    if (acc?.reached) break;
  }
  if (last.accumulator) last.notes = await legNotes(last.accumulator.legs);
  return last;
}
