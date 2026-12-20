/** The scanner's filters, shared by the page and the server. */
import { z } from 'zod';
import { MARKETS } from '../server/lib/markets';

const pct = z.coerce.number().int().min(0).max(100);
const price = z.coerce.number().min(1).max(1000);
const goals = z.coerce.number().min(0).max(10);
const wins = z.coerce.number().int().min(0).max(5);

/** One entry per filter, so a single bad value can be dropped without losing the rest. */
export const FILTER_SHAPE = {
  when: z.enum(['today', 'tomorrow', 'week']),
  league: z.string().min(1).max(60),
  /** No market means each match's published tip. */
  market: z.enum(MARKETS),
  minProb: pct,
  maxProb: pct,
  minOdds: price,
  maxOdds: price,
  /** Both teams' expected goals added together. */
  minXg: goals,
  maxXg: goals,
  /** Wins in each team's last five games. */
  minHomeWins: wins,
  minAwayWins: wins,
  /** Share of its recent home games the home side won, and of its away games the away side won. */
  minHomeVenue: pct,
  minAwayVenue: pct,
  /** Share of both teams' last ten games. */
  minBtts: pct,
  minOver25: pct,
  maxOver25: pct,
  /** Goals a game each team has scored over its last ten. */
  minScored: goals,
  quality: z.enum(['medium', 'high']),
  sort: z.enum(['probability', 'kickoff', 'xg', 'edge']),
};
export const filterSchema = z.object(FILTER_SHAPE).partial();
export type ScanFilters = z.infer<typeof filterSchema>;

export const ADVANCED_FILTERS = [
  'minOdds', 'maxOdds', 'minXg', 'maxXg', 'minHomeWins', 'minAwayWins', 'minHomeVenue', 'minAwayVenue',
  'minBtts', 'minOver25', 'maxOver25', 'minScored', 'quality',
] as const satisfies readonly (keyof ScanFilters)[];

export const usesAdvanced = (f: ScanFilters) =>
  ADVANCED_FILTERS.some((k) => f[k] !== undefined) || f.sort === 'xg' || f.sort === 'edge';

/** Keeps the values that are valid and drops the others (for text a model or a parser produced). */
export function cleanFilters(input: Record<string, unknown>): ScanFilters {
  const out: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(FILTER_SHAPE)) {
    const v = input[key];
    if (v === undefined || v === null || v === '') continue;
    const parsed = schema.safeParse(v);
    if (parsed.success) out[key] = parsed.data;
  }
  return out as ScanFilters;
}
