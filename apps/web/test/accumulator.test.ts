import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { pickAccumulator, windowFor } from '../src/server/services/accumulatorBuilder';
import { accumulatorIntent, generateReply } from '../src/server/services/ai';
import { runTool, type ToolContext } from '../src/server/services/aiTools';
import type { MatchDTO } from '../src/server/services/matches';
import { makeApp, pool, type App } from './helpers';

let n = 0;
type Mk = { market: string; confidence: number; price: number; implied?: number; edge?: number };
function match(markets: Mk[], over: Partial<MatchDTO> = {}): MatchDTO {
  n++;
  return {
    id: `id-${n}`, sport: 'football', league: { id: 1, slug: 'lg', name: 'League', country: null, logoUrl: null, flagUrl: null },
    kickoffAt: `2026-12-19T${String(10 + (n % 10)).padStart(2, '0')}:00:00Z`, status: 'upcoming', clock: null, homeScore: null, awayScore: null,
    home: { id: n * 2, name: `Home ${n}`, shortName: null, logoUrl: null, colors: { primary: '#000', secondary: '#fff' } },
    away: { id: n * 2 + 1, name: `Away ${n}`, shortName: null, logoUrl: null, colors: { primary: '#000', secondary: '#fff' } },
    analysis: 'picked', retro: false, tip: null, events: [],
    markets: markets.map((k) => ({
      market: k.market as any, label: k.market, confidence: k.confidence, selected: false,
      odds: { price: k.price, bookmaker: 'b', implied: k.implied ?? 100 / k.price, books: 5, edge: k.edge ?? 2, value: 1, updatedAt: '2026-12-19T00:00:00Z' },
    })),
    ...over,
  } as MatchDTO;
}
const win = (confidence: number, price: number): Mk => ({ market: 'home_win', confidence, price });
const pool10 = () => [win(80, 1.5), win(75, 1.6), win(72, 1.7), win(70, 1.8), win(66, 1.9), win(64, 2.0), win(62, 2.2), win(60, 2.4)].map((k) => match([k]));

describe('accumulator builder', () => {
  it('reaches the odds asked for, with one selection per match and the prices multiplied', () => {
    const matches = pool10();
    const acc = pickAccumulator(matches, { targetOdds: 5 })!;
    expect(acc.reached).toBe(true);
    expect(acc.odds).toBeGreaterThanOrEqual(5 * 0.985);
    expect(acc.odds).toBeLessThanOrEqual(5 * 1.25);
    expect(acc.legs.length).toBeGreaterThanOrEqual(2);
    expect(new Set(acc.legs.map((l) => l.matchId)).size).toBe(acc.legs.length);
    expect(acc.odds).toBe(Math.round(acc.legs.reduce((x, l) => x * l.price, 1) * 100) / 100);
    expect(acc.chance).toBe(Math.round(acc.legs.reduce((x, l) => x * l.confidence / 100, 1) * 1000) / 10);
    expect(acc.target).toBe(5);
  });

  it('keeps the legs in kickoff order', () => {
    const acc = pickAccumulator(pool10(), { targetOdds: 8 })!;
    const times = acc.legs.map((l) => l.kickoffAt);
    expect(times).toEqual([...times].sort());
  });

  it('scales up to large odds, using as many selections as it needs', () => {
    const acc = pickAccumulator(pool10(), { targetOdds: 30 })!;
    expect(acc.reached).toBe(true);
    expect(acc.odds).toBeGreaterThanOrEqual(30 * 0.985);
    expect(acc.legs.length).toBeGreaterThan(3);
  });

  it('uses more selections for very large odds, and any odds from 1.5 up', () => {
    // prices of 1.3 to 1.9, each rated a little above the bookmakers: 400 odds needs ten or more of them
    const many = Array.from({ length: 40 }, (_, i) => { const price = 1.3 + (i % 4) * 0.2; return match([win(Math.round(100 / price) + 3, price)]); });
    const big = pickAccumulator(many, { targetOdds: 400 })!;
    expect(big.reached).toBe(true);
    expect(big.legs.length).toBeGreaterThan(8);
    expect(big.legs.length).toBeLessThanOrEqual(12);
    for (const t of [1.5, 2.5, 7.5, 15]) expect(pickAccumulator(many, { targetOdds: t })!.odds).toBeGreaterThanOrEqual(t * 0.985);
  });

  it('gives an exact number of selections when asked, the most likely ones when no odds are named', () => {
    const acc = pickAccumulator(pool10(), { legs: 3 })!;
    expect(acc.legs).toHaveLength(3);
    expect(acc.legs.map((l) => l.confidence).sort((a, b) => b - a)).toEqual([80, 75, 72]);
    expect(acc.target).toBeNull();
    // odds and a number of selections together: exactly that many legs reach the odds
    const both = pickAccumulator(pool10(), { legs: 3, targetOdds: 6 })!;
    expect(both.legs).toHaveLength(3);
    expect(both.odds).toBeGreaterThanOrEqual(6 * 0.985);
  });

  it('leaves out matches it is told to, postponed and started matches, unpriced and weak picks', () => {
    const matches = pool10();
    const skipped = matches.slice(0, 3).map((m) => m.id);
    const acc = pickAccumulator(matches, { targetOdds: 5, excludeMatchIds: skipped })!;
    expect(acc.legs.some((l) => skipped.includes(l.matchId))).toBe(false);

    const none = pickAccumulator([
      match([win(80, 1.5)], { clock: 'Postponed' }), match([win(80, 1.5)], { status: 'live' }),
      match([win(50, 2.0)]), // under the confidence floor
      match([win(80, 1.1)]), // priced too short to be worth a leg
      match([{ market: 'home_win', confidence: 80, price: 1.9, edge: 20 }]), // the model far above the bookmakers
    ], { targetOdds: 2 });
    expect(none).toBeNull();
  });

  it('uses only one market of a match, and only the market asked for', () => {
    const m = match([win(80, 1.5), { market: 'over_2_5', confidence: 78, price: 1.6 }, { market: 'btts_yes', confidence: 70, price: 1.7 }]);
    const acc = pickAccumulator([m, ...pool10()], { legs: 4 })!;
    expect(acc.legs.filter((l) => l.matchId === m.id)).toHaveLength(1);
    const over = pickAccumulator([m, match([{ market: 'over_2_5', confidence: 70, price: 1.8 }])], { legs: 2, market: 'over_2_5' as any })!;
    expect(over.legs.every((l) => l.market === 'over_2_5')).toBe(true);
  });

  it('weighs the bookmakers too: a leg both sides like beats one only the model likes', () => {
    const agreed = match([{ market: 'home_win', confidence: 70, price: 1.6, implied: 66 }]);
    const lonely = match([{ market: 'home_win', confidence: 72, price: 1.6, implied: 45, edge: 10 }]);
    const acc = pickAccumulator([lonely, agreed], { legs: 1 })!;
    expect(acc.legs[0].matchId).toBe(agreed.id);
  });

  it('returns the highest price it can, marked not reached, when the odds cannot be made', () => {
    const acc = pickAccumulator([match([win(70, 1.5)]), match([win(70, 1.6)])], { targetOdds: 50 })!;
    expect(acc.reached).toBe(false);
    expect(acc.odds).toBe(2.4);
    expect(pickAccumulator([], { targetOdds: 5 })).toBeNull();
  });
});

describe('accumulator days', () => {
  const friday = new Date('2026-12-18T10:00:00Z');
  it('runs today to midnight, tomorrow for one UTC day, the weekend over Saturday and Sunday', () => {
    expect(windowFor('today', friday)).toEqual({ from: '2026-12-18T10:00:00.000Z', to: '2026-12-19T00:00:00.000Z' });
    expect(windowFor('tomorrow', friday)).toEqual({ from: '2026-12-19T00:00:00.000Z', to: '2026-12-20T00:00:00.000Z' });
    expect(windowFor('weekend', friday)).toEqual({ from: '2026-12-19T00:00:00.000Z', to: '2026-12-21T00:00:00.000Z' });
    expect(windowFor('next_7_days', friday).to).toBe('2026-12-25T10:00:00.000Z');
  });
  it('shows only what is left of the weekend once it has begun', () => {
    expect(windowFor('weekend', new Date('2026-12-20T10:00:00Z'))).toEqual({ from: '2026-12-20T10:00:00.000Z', to: '2026-12-21T00:00:00.000Z' });
    expect(windowFor('weekend', new Date('2026-12-19T09:00:00Z'))).toEqual({ from: '2026-12-19T09:00:00.000Z', to: '2026-12-21T00:00:00.000Z' });
  });
});

describe('reading an accumulator request', () => {
  it('understands odds, number words, a number of games and the day', () => {
    expect(accumulatorIntent('Give me 5 odds for today')).toEqual({ targetOdds: 5, legs: undefined, when: 'today' });
    expect(accumulatorIntent('give me five odds')).toMatchObject({ targetOdds: 5 });
    expect(accumulatorIntent('Build a 10 odds accumulator for the weekend')).toMatchObject({ targetOdds: 10, when: 'weekend' });
    expect(accumulatorIntent('pick 4 games for tomorrow')).toEqual({ targetOdds: undefined, legs: 4, when: 'tomorrow' });
    expect(accumulatorIntent('I want an acca of 2.5 odds')).toMatchObject({ targetOdds: 2.5 });
  });
  it('leaves ordinary questions alone', () => {
    for (const q of ['Tell me everything about Arsenal', 'Which 3 teams have the highest confidence today?', 'What are the odds for Arsenal?', 'How accurate are the picks?']) {
      expect(accumulatorIntent(q)).toBeNull();
    }
  });
});

// ---------------------------------------------------------------- with the database

let app: App;
beforeAll(async () => { app = await makeApp(); });
afterAll(async () => { await app.close(); });

const stamp = Date.now();
let leagueId = 0, leagueSlug = '';
const ctx = (): ToolContext => ({ cards: new Map() });

async function seed() {
  leagueSlug = `acc-${stamp}`;
  leagueId = (await pool.query(`INSERT INTO leagues (slug, name, sport, country) VALUES ($1, $2, 'football', 'Testland') RETURNING id`, [leagueSlug, `Acca League ${stamp}`])).rows[0].id;
  const rows: [number, number, number][] = [[78, 1.5, 66], [74, 1.6, 62], [71, 1.7, 58], [68, 1.8, 55], [65, 1.9, 52]];
  for (const [i, [conf, price, implied]] of rows.entries()) {
    const team = async (name: string) => (await pool.query(`INSERT INTO teams (name, sport, league_id) VALUES ($1, 'football', $2) RETURNING id`, [`${name} ${i} ${stamp}`, leagueId])).rows[0].id;
    const h = await team('Acca Home'), a = await team('Acca Away');
    const m = (await pool.query(
      `INSERT INTO matches (sport, league_id, home_team_id, away_team_id, kickoff_at, status) VALUES ('football',$1,$2,$3, now() + interval '3 hours','upcoming') RETURNING id`, [leagueId, h, a])).rows[0].id;
    await pool.query(`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1,'home_win',$2,true)`, [m, conf]);
    await pool.query(`INSERT INTO match_odds (match_id, market, odds, bookmaker, implied, books) VALUES ($1,'home_win',$2,'TestBook',$3,5)`, [m, price, implied]);
    await pool.query(`UPDATE matches SET analysis_status = 'picked' WHERE id = $1`, [m]);
  }
}
async function cleanup() {
  await pool.query(`DELETE FROM matches WHERE league_id = $1`, [leagueId]);
  await pool.query(`DELETE FROM teams WHERE league_id = $1`, [leagueId]);
  await pool.query(`DELETE FROM leagues WHERE id = $1`, [leagueId]);
}

describe('accumulator tool and chat', () => {
  beforeAll(seed);
  afterAll(cleanup);

  it('builds the slip from real picks, keeps it for the answer and explains how to word it', async () => {
    const c = ctx();
    const r = await runTool('build_accumulator', { target_odds: 3, league: leagueSlug, when: 'next_3_days' }, c);
    expect(r.isError).toBe(false);
    const out = JSON.parse(r.content);
    expect(out).toMatchObject({ built: true, reachedTarget: true, targetOdds: 3 });
    expect(out.combinedOdds).toBeGreaterThanOrEqual(3 * 0.985);
    expect(out.selections.length).toBeGreaterThanOrEqual(2);
    expect(out.selections[0]).toMatchObject({ bestPrice: expect.any(Number), bookmaker: 'TestBook', modelConfidencePct: expect.any(Number) });
    expect(c.slip!.legs).toHaveLength(out.selections.length);
    expect(c.slip!.odds).toBe(out.combinedOdds);
  });

  it('swaps a game when told to leave it out', async () => {
    const first = JSON.parse((await runTool('build_accumulator', { legs: 2, league: leagueSlug, when: 'next_3_days' }, ctx())).content);
    const drop = first.selections[0].matchId;
    const again = JSON.parse((await runTool('build_accumulator', { legs: 2, league: leagueSlug, when: 'next_3_days', exclude_match_ids: [drop] }, ctx())).content);
    expect(again.selections.map((s: any) => s.matchId)).not.toContain(drop);
  });

  it('says so when nothing fits, and asks for odds or a number of selections', async () => {
    expect(JSON.parse((await runTool('build_accumulator', {}, ctx())).content)).toMatchObject({ built: false });
    // The fixtures kick off three hours from now, so after 21:00 UTC they are on tomorrow's UTC day: ask for the other day.
    const emptyDay = new Date(Date.now() + 3 * 3600_000).getUTCDate() === new Date().getUTCDate() ? 'tomorrow' : 'today';
    const none = JSON.parse((await runTool('build_accumulator', { target_odds: 5, league: leagueSlug, when: emptyDay }, ctx())).content);
    expect(none.built).toBe(false);
    expect(JSON.parse((await runTool('build_accumulator', { target_odds: 5, league: 'no such league zz' }, ctx())).content).built).toBe(false);
    expect(JSON.parse((await runTool('build_accumulator', { target_odds: 5, market: 'nonsense' }, ctx())).content).built).toBe(false);
  });

  it('returns the slip with the model\'s answer and no separate pick cards', async () => {
    const script: any[] = [
      { stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'tool_use', id: 'tu_1', name: 'build_accumulator', input: { target_odds: 3, league: leagueSlug, when: 'next_3_days' } }] },
      { stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: 'Here is your accumulator.' }] },
    ];
    const client = { beta: { messages: { create: async () => script.shift() } } } as unknown as Anthropic;
    const r = await generateReply({ question: 'Give me 3 odds', history: [], client });
    expect(r.source).toBe('claude');
    expect(r.content).toBe('Here is your accumulator.');
    expect(r.cards).toEqual([]);
    expect(r.slip!.odds).toBeGreaterThanOrEqual(3 * 0.985);
  });

  it('still builds it, from the data alone, when the model is not available', async () => {
    const r = await generateReply({ question: 'Give me 3 odds', history: [], client: null });
    expect(r.source).toBe('rules');
    expect(r.slip).toBeTruthy();
    expect(r.slip!.legs.length).toBeGreaterThanOrEqual(2);
    expect(r.content).toContain('combined odds of');
    expect(r.content).toContain('never guarantees');
    for (const l of r.slip!.legs) expect(r.content).toContain(`${l.home} vs ${l.away}`);
  });
});
