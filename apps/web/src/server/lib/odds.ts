import type { Market } from './markets';

/** API-Football bet ids for the markets the model predicts. */
export const BET_WINNER = 1;
export const BET_OVER_UNDER = 5;
export const BET_BTTS = 8;
export const BET_DOUBLE_CHANCE = 12;
export const BET_HT_OVER_UNDER = 6;
export const BET_HOME_TOTAL = 16;
export const BET_AWAY_TOTAL = 17;
export const BET_CORNERS = 45;
export const BET_HT_CORNERS = 77;
export const ODDS_BETS = [
  BET_WINNER, BET_OVER_UNDER, BET_BTTS, BET_DOUBLE_CHANCE, BET_HT_OVER_UNDER, BET_HOME_TOTAL, BET_AWAY_TOTAL, BET_CORNERS, BET_HT_CORNERS,
] as const;

/** What the bookmakers say about one market of one match. */
export interface OddsQuote {
  /** Best decimal price on offer across the bookmakers. */
  best: number;
  bookmaker: string;
  /** Bookmakers' probability in percent: each bookmaker's prices with its margin removed, averaged. */
  implied: number;
  /** How many bookmakers priced this market. */
  books: number;
}
export type MatchOdds = Partial<Record<Market, OddsQuote>>;

/**
 * A complete set of mutually exclusive outcomes priced together. `total` is what their fair probabilities add up to.
 * An outcome with `market: null` is not one we publish (e.g. Under 1.5) but is needed to take the margin out of its pair.
 */
interface Group { total: number; outcomes: { market: Market | null; odd: number }[] }

const OVER_UNDER_LINES: Record<string, { over: Market | null; under: Market | null }> = {
  '1.5': { over: 'over_1_5', under: null },
  '2.5': { over: 'over_2_5', under: 'under_2_5' },
  '3.5': { over: 'over_3_5', under: 'under_3_5' },
};

/** Over/under bets on one team's goals, or on the first half's goals: the lines we publish, each paired with its Under to take out the margin. */
const SIDE_LINES: Record<number, Record<string, Market>> = {
  [BET_HT_OVER_UNDER]: { '0.5': 'ht_over_0_5', '1.5': 'ht_over_1_5' },
  [BET_HOME_TOTAL]: { '0.5': 'home_over_0_5', '1.5': 'home_over_1_5' },
  [BET_AWAY_TOTAL]: { '0.5': 'away_over_0_5', '1.5': 'away_over_1_5' },
  [BET_CORNERS]: { '7.5': 'corners_over_7_5', '8.5': 'corners_over_8_5', '9.5': 'corners_over_9_5', '10.5': 'corners_over_10_5', '11.5': 'corners_over_11_5' },
  [BET_HT_CORNERS]: { '3.5': 'ht_corners_over_3_5', '4.5': 'ht_corners_over_4_5', '5.5': 'ht_corners_over_5_5' },
};

const price = (v: unknown): number | null => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) && n > 1 ? n : null;
};

/** Splits one bookmaker's bet into complete outcome groups. Incomplete sets are dropped. */
function groupsOf(betId: number, values: { value: string; odd: string }[] | undefined): Group[] {
  const byName = new Map<string, number>();
  for (const v of values ?? []) {
    const p = price(v.odd);
    if (p) byName.set(String(v.value).trim().toLowerCase(), p);
  }
  const need = (...names: string[]) => (names.every((n) => byName.has(n)) ? names.map((n) => byName.get(n)!) : null);

  if (betId === BET_WINNER) {
    const o = need('home', 'draw', 'away');
    return o ? [{ total: 1, outcomes: [
      { market: 'home_win', odd: o[0] }, { market: 'draw', odd: o[1] }, { market: 'away_win', odd: o[2] }] }] : [];
  }
  if (betId === BET_DOUBLE_CHANCE) {
    const o = need('home/draw', 'home/away', 'draw/away');
    // Each match result sits in exactly two of the three combinations, so the fair probabilities add up to 2.
    return o ? [{ total: 2, outcomes: [
      { market: 'home_or_draw', odd: o[0] }, { market: 'home_or_away', odd: o[1] }, { market: 'away_or_draw', odd: o[2] }] }] : [];
  }
  if (betId === BET_BTTS) {
    const o = need('yes', 'no');
    return o ? [{ total: 1, outcomes: [{ market: 'btts_yes', odd: o[0] }, { market: 'btts_no', odd: o[1] }] }] : [];
  }
  if (betId === BET_OVER_UNDER) {
    const groups: Group[] = [];
    for (const [line, mk] of Object.entries(OVER_UNDER_LINES)) {
      const o = need(`over ${line}`, `under ${line}`);
      if (o) groups.push({ total: 1, outcomes: [{ market: mk.over, odd: o[0] }, { market: mk.under, odd: o[1] }] });
    }
    return groups;
  }
  const lines = SIDE_LINES[betId];
  if (lines) {
    const groups: Group[] = [];
    for (const [line, over] of Object.entries(lines)) {
      const o = need(`over ${line}`, `under ${line}`);
      if (o) groups.push({ total: 1, outcomes: [{ market: over, odd: o[0] }, { market: null, odd: o[1] }] });
    }
    return groups;
  }
  return [];
}

/**
 * Combines every bookmaker's prices into one quote per market: the best price on offer, and the consensus probability
 * with each bookmaker's margin taken out proportionally (so the figure is what the market thinks, not what it charges).
 * Sets whose margin is implausible (a mis-keyed price) are ignored.
 */
export function summariseOdds(bookmakers: any[] | undefined): MatchOdds {
  const acc = new Map<Market, { fair: number[]; best: number; bookmaker: string }>();
  for (const bk of bookmakers ?? []) {
    for (const bet of bk?.bets ?? []) {
      for (const g of groupsOf(Number(bet.id), bet.values)) {
        const sum = g.outcomes.reduce((s, o) => s + 1 / o.odd, 0);
        // Football margins run 2-15%; a total outside 0.98-1.35 of the fair sum is a data error.
        if (sum < g.total * 0.98 || sum > g.total * 1.35) continue;
        for (const o of g.outcomes) {
          if (!o.market) continue;
          const a = acc.get(o.market) ?? acc.set(o.market, { fair: [], best: 0, bookmaker: '' }).get(o.market)!;
          a.fair.push(((1 / o.odd) / sum) * g.total);
          if (o.odd > a.best) { a.best = o.odd; a.bookmaker = String(bk.name ?? bk.id); }
        }
      }
    }
  }
  const out: MatchOdds = {};
  for (const [market, a] of acc) {
    const mean = a.fair.reduce((s, x) => s + x, 0) / a.fair.length;
    out[market] = { best: a.best, bookmaker: a.bookmaker, implied: Math.round(mean * 1000) / 10, books: a.fair.length };
  }
  return out;
}

/**
 * How the model's calibrated confidence compares with the market for one market.
 * `edge` is percentage points above the market's own probability. `value` is the expected profit per unit staked at the
 * best price if the model's probability is right (positive = the price is longer than the model thinks it should be).
 */
export function compareToMarket(confidencePct: number, q: Pick<OddsQuote, 'best' | 'implied'>): { edge: number; value: number } {
  return {
    edge: Math.round((confidencePct - q.implied) * 10) / 10,
    value: Math.round(((confidencePct / 100) * q.best - 1) * 1000) / 10,
  };
}
