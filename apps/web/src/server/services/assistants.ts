/** The accumulator assistant and the risk analyser. The choosing and the figures are plain code; Claude only words them. */
import { iso, list, query } from '../db';
import { MARKET_LABELS, type Market } from '../lib/markets';
import { quote } from '../lib/slip';
import { narrate } from './llm';
import { scan, type ScanRow } from './scanner';
import { resolvePicks, type Pick } from './slips';

export interface AccumulatorInput { legs: number; minProbability: number; when?: 'today' | 'tomorrow' | 'week'; market?: Market; tz?: number }

/** One selection per match, highest probability first, skipping fixtures there is too little data about. */
export async function accumulator(input: AccumulatorInput) {
  const found = await scan({ when: input.when, market: input.market, minProb: input.minProbability }, { tz: input.tz });
  const usable = found.items.filter((r) => r.quality !== 'low');
  const chosen: ScanRow[] = [];
  for (const row of usable) {
    if (chosen.length === input.legs) break;
    if (!chosen.some((c) => c.matchId === row.matchId)) chosen.push(row);
  }
  if (!chosen.length) {
    return { picks: [] as Pick[], quote: null, considered: found.total, explanation: null, explanationSource: 'rules' as const, used: undefined,
      note: 'No fixture meets these settings with enough data behind it. Try a lower minimum probability or a longer period.' };
  }
  const picks = chosen.map((c) => ({ matchId: c.matchId, market: c.market }));
  const legs = await resolvePicks(picks);
  const q = quote(legs);
  const facts = [
    `${chosen.length} selections; combined probability ${q.combinedProbability ?? 'not available'}%.`,
    ...chosen.map((c) => `${c.home} v ${c.away} (${c.league.name}): ${c.label} ${c.probability}%, data quality ${c.quality}`
      + (c.xg ? `, expected goals ${c.xg.home.toFixed(2)} and ${c.xg.away.toFixed(2)}` : '')
      + (c.form.home && c.form.away ? `, wins in last 5: ${c.form.home.wins5} and ${c.form.away.wins5}` : '')
      + (c.odds ? `, bookmakers' chance ${Math.round(c.odds.implied)}%` : ', no bookmaker price')),
  ].join('\n');
  const written = await narrate(
    'These selections were chosen for having the highest model probabilities. Say what supports them, which is the weakest and what could make the combination fail.',
    facts,
    `${chosen.length === 1 ? 'This is the highest model probability that met your settings' : `These are the ${chosen.length} highest model probabilities that met your settings, one per match. All of them have to happen`}${q.combinedProbability != null ? `, which the estimates put at ${q.combinedProbability}%` : ''}. ${chosen.length === 1 ? 'It is not certain' : 'None of them is certain'}.`);
  return {
    picks, quote: { selections: legs.map(({ model: _m, ...l }) => l), ...q }, considered: found.total,
    explanation: written.text, explanationSource: written.source, used: written.used,
    note: chosen.length < input.legs ? `Only ${chosen.length} fixtures met these settings.` : null,
  };
}

export type RiskLevel = 'high' | 'elevated' | 'moderate';
export interface SelectionRisk { matchId: string; market: Market; label: string; match: string; probability: number; level: RiskLevel; reasons: string[] }

/** How far apart the model and the bookmakers must be before it counts against a selection, in points. */
const BIG_GAP = 15;

export async function analyseRisk(picks: Pick[]) {
  const legs = await resolvePicks(picks);
  const ids = [...new Set(picks.map((p) => p.matchId))];
  const rows = new Map<string, ScanRow>();
  for (const market of new Set(picks.map((p) => p.market))) {
    for (const r of (await scan({ market }, { ids })).items) rows.set(`${r.matchId}:${market}`, r);
  }
  const tips = new Map((await query<any>(
    'SELECT match_id, market, confidence FROM match_predictions WHERE is_selected = 1 AND match_id IN (SELECT value FROM json_each(?))', [list(ids)]))
    .map((t) => [t.match_id, t]));
  const injuries = await query<any>(
    `SELECT match_id, count(*) FILTER (WHERE kind = 'out') AS out FROM match_injuries WHERE match_id IN (SELECT value FROM json_each(?)) GROUP BY match_id`, [list(ids)]);
  const moves = await query<any>(
    `SELECT match_id, market, implied, captured_at FROM odds_history WHERE match_id IN (SELECT value FROM json_each(?)) ORDER BY captured_at`, [list(ids)]);

  const selections: SelectionRisk[] = legs.map((leg) => {
    const r = rows.get(`${leg.matchId}:${leg.market}`);
    const reasons: string[] = [];
    /** Serious reasons count double. */
    let score = 0;
    const add = (weight: number, text: string) => { score += weight; reasons.push(text); };

    const fails = 100 - leg.probability;
    add(0, `The model expects this to fail about ${fails} ${fails === 1 ? 'time' : 'times'} in 100.`);
    if (leg.probability < 55) add(2, 'It is close to a coin toss.');
    else if (leg.probability < 70) add(1, 'The probability is moderate.');
    if (!r) add(1, 'It is more than a week away, so form and prices will have changed by then.');
    else {
      if (r.quality === 'low') add(2, 'There is very little data about these teams.');
      else if (r.quality === 'medium') add(1, 'The data about these teams is only partial.');
      if (r.odds && r.odds.edge >= BIG_GAP) add(2, `The bookmakers rate it much less likely (${Math.round(r.odds.implied)}%) than the model. In our backtests they were usually closer.`);
      else if (!r.odds) add(1, 'No bookmaker price to check the model against.');
    }
    const tip = tips.get(leg.matchId);
    if (tip && tip.market !== leg.market && leg.probability < tip.confidence) add(1, `The model’s own tip for this match is ${MARKET_LABELS[tip.market as Market]} (${tip.confidence}%).`);
    const history = moves.filter((m) => m.match_id === leg.matchId && m.market === leg.market);
    if (history.length > 1 && history[0].implied - history.at(-1)!.implied >= 5) {
      add(1, `The bookmakers’ chance has fallen from ${Math.round(history[0].implied)}% to ${Math.round(history.at(-1)!.implied)}% since it was first recorded.`);
    }
    const out = injuries.find((i) => i.match_id === leg.matchId)?.out;
    if (out) add(1, `${out} player${out === 1 ? ' is' : 's are'} listed as out. The model does not know who plays.`);
    else add(0, 'The model does not use line-ups or injuries.');

    return { matchId: leg.matchId!, market: leg.market, label: leg.label, match: `${leg.home} v ${leg.away}`, probability: leg.probability,
      level: score >= 3 ? 'high' : score >= 1 ? 'elevated' : 'moderate', reasons };
  });

  const q = quote(legs);
  const slip: string[] = [];
  if (legs.length > 1) slip.push(`${legs.length === 2 ? 'Both' : `All ${legs.length}`} selections have to happen${q.combinedProbability != null ? `; the estimates put that at ${q.combinedProbability}%` : ''}.`);
  const weakest = [...selections].sort((a, b) => a.probability - b.probability)[0];
  if (legs.length > 1) slip.push(`The weakest selection is ${weakest.label} in ${weakest.match} (${weakest.probability}%).`);
  slip.push(...q.warnings.map((w) => w.text));
  const level: RiskLevel = q.combinedProbability === 0 || (q.combinedProbability != null && q.combinedProbability < 35) || selections.some((s) => s.level === 'high')
    ? 'high' : legs.length > 1 || selections.some((s) => s.level === 'elevated') ? 'elevated' : 'moderate';

  const facts = [`Overall risk: ${level}.`, ...slip, ...selections.map((s) => `${s.match}: ${s.label} ${s.probability}%, risk ${s.level}. ${s.reasons.join(' ')}`)].join('\n');
  const written = await narrate('Explain where the risk on this slip lies, most important first.', facts,
    `Overall the risk is ${level}. The reasons are listed below, for the slip and for each selection. No level here means a selection is certain.`);
  return { level, slip, selections, explanation: written.text, explanationSource: written.source, used: written.used, checkedAt: iso() };
}
