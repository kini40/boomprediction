/** Reads scanner filters out of a sentence without AI: the fallback when Claude is not available. */
import { cleanFilters, type ScanFilters } from '../../lib/scanner';
import { MARKETS } from './markets';

// A side's goals and the first half come first, so "home over 1.5" is not read as plain "over 1.5".
const MARKET_WORDS: [RegExp, string][] = [
  [/(1st|first)[- ]half.{0,20}over\s*1\.5|over\s*1\.5.{0,20}(1st|first)[- ]half|\bht\s*over\s*1\.5/, 'ht_over_1_5'],
  [/(1st|first)[- ]half.{0,20}over\s*0\.5|over\s*0\.5.{0,20}(1st|first)[- ]half|\bht\s*over\s*0\.5/, 'ht_over_0_5'],
  [/home (team )?(to score )?over\s*1\.5|home team.{0,12}2\+? goals/, 'home_over_1_5'], [/home (team )?(to score )?over\s*0\.5|home team to score/, 'home_over_0_5'],
  [/away (team )?(to score )?over\s*1\.5|away team.{0,12}2\+? goals/, 'away_over_1_5'], [/away (team )?(to score )?over\s*0\.5|away team to score/, 'away_over_0_5'],
  [/over\s*1\.5/, 'over_1_5'], [/over\s*3\.5/, 'over_3_5'], [/over\s*2\.5/, 'over_2_5'],
  [/under\s*3\.5/, 'under_3_5'], [/under\s*2\.5/, 'under_2_5'],
  [/both teams (not to|to not|won'?t) score|btts\s*no\b/, 'btts_no'], [/both teams( to)? scor|btts|gg\b/, 'btts_yes'],
  [/home or draw|1x\b/, 'home_or_draw'], [/away or draw|x2\b/, 'away_or_draw'],
  [/home (team )?(win|victor)/, 'home_win'], [/away (team )?(win|victor)/, 'away_win'], [/\bdraws?\b/, 'draw'],
];

/** "over 9.5 corners", "10+ corners" or "first half corners over 4.5" -> the corner line we publish, if there is one. */
function cornerMarket(q: string): string | undefined {
  if (!/corner/.test(q)) return undefined;
  const over = q.match(/(?:over|above|more than)\s*(\d+)(?:\.5)?/)?.[1];
  const plus = q.match(/(\d+)\s*\+/)?.[1];
  const n = over != null ? Number(over) : plus != null ? Number(plus) - 1 : null;
  const firstHalf = /(1st|first)[- ]half|\bht\b/.test(q);
  const market = `${firstHalf ? 'ht_' : ''}corners_over_${n}_5`;
  return n != null && (MARKETS as readonly string[]).includes(market) ? market : undefined;
}

export function readQuestion(question: string, leagues: { slug: string; name: string }[]): ScanFilters {
  const q = question.toLowerCase();
  const f: Record<string, unknown> = {};
  f.market = cornerMarket(q) ?? MARKET_WORDS.find(([re]) => re.test(q))?.[1];
  f.when = /\btomorrow\b/.test(q) ? 'tomorrow' : /\btoday|tonight\b/.test(q) ? 'today' : /\bweek(end)?\b/.test(q) ? 'week' : undefined;
  // The longest name first, so "Premier League 2" is not read as "Premier League".
  f.league = [...leagues].sort((a, b) => b.name.length - a.name.length).find((l) => q.includes(l.name.toLowerCase()))?.slug;

  const min = q.match(/(?:at least|above|over|more than|minimum(?: of)?|>=?)\s*(\d{2})\s*(?:%|percent)/) ?? q.match(/(\d{2})\s*(?:%|percent)\s*(?:\+|or (?:more|higher|above)|and (?:above|over))/);
  const max = q.match(/(?:at most|below|under|less than|maximum(?: of)?|<=?)\s*(\d{2})\s*(?:%|percent)/);
  f.minProb = min?.[1];
  f.maxProb = max?.[1];
  f.minOdds = q.match(/odds\s*(?:above|over|at least|of at least|from)\s*(\d+(?:\.\d+)?)/)?.[1];
  f.maxOdds = q.match(/odds\s*(?:below|under|at most|up to)\s*(\d+(?:\.\d+)?)/)?.[1];
  if (/high (data )?quality|reliable data/.test(q)) f.quality = 'high';
  if (/high[- ]scoring|lots of goals/.test(q) && !f.market) f.market = 'over_2_5';
  if (/value|edge/.test(q)) f.sort = 'edge';
  return cleanFilters(f);
}
