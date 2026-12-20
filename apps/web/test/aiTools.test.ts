import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { pool } from './helpers';
import { generateReply } from '../src/server/services/ai';
import { runTool, TOOLS, type ToolContext } from '../src/server/services/aiTools';
import { makeApp, type App } from './helpers';

let app: App;
beforeAll(async () => { app = await makeApp(); });
afterAll(async () => { await app.close(); });

const stamp = Date.now();
const ctx = (): ToolContext => ({ cards: new Map() });
const ids: Record<string, number> = {};

async function seed() {
  const lg = (await pool.query(
    `INSERT INTO leagues (slug, name, sport, country) VALUES ($1, $2, 'football', 'Testland') RETURNING id`,
    [`aitest-${stamp}`, `AI Test League ${stamp}`])).rows[0].id as number;
  const team = async (name: string, ext: number) => (await pool.query(
    `INSERT INTO teams (name, sport, league_id, ext_id) VALUES ($1, 'football', $2, $3) RETURNING id`, [name, lg, ext])).rows[0].id as number;
  ids.lg = lg;
  ids.a = await team(`Zorblax United ${stamp}`, 9_000_001);
  ids.b = await team(`Quenby Rovers ${stamp}`, 9_000_002);
  await pool.query(`INSERT INTO standings (league_id, team_id, played, won, drawn, lost, goals_for, goals_against, points) VALUES ($1,$2,10,7,2,1,20,8,23), ($1,$3,10,3,3,4,11,13,12)`, [lg, ids.a, ids.b]);
  await pool.query(`INSERT INTO scorers (league_id, player_name, team_id, goals, assists) VALUES ($1,'Ada Striker',$2,9,3)`, [lg, ids.a]);
  const m = (await pool.query(
    `INSERT INTO matches (sport, league_id, home_team_id, away_team_id, kickoff_at, status) VALUES ('football',$1,$2,$3, now() + interval '1 day','upcoming') RETURNING id`,
    [lg, ids.a, ids.b])).rows[0].id as string;
  await pool.query(`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1,'home_win',71,true), ($1,'over_2_5',58,false)`, [m]);
  await pool.query(`UPDATE matches SET analysis_status = 'picked' WHERE id = $1`, [m]);
  ids.m = m as unknown as number;
  // cached form for team A (so no download is attempted)
  await pool.query(`INSERT INTO insights_sync (key, synced_at) VALUES ('team:9000001', now()) ON CONFLICT (key) DO UPDATE SET synced_at = now()`);
  await pool.query(
    `INSERT INTO past_results (fixture_ext, played_at, league_name, home_ext, home_name, away_ext, away_name, hg, ag)
     VALUES (8000001, now() - interval '5 days', 'Cup', 9000001, 'Zorblax United', 9000099, 'Other FC', 3, 1),
            (8000002, now() - interval '12 days', 'Cup', 9000098, 'Third FC', 9000001, 'Zorblax United', 0, 0),
            (8000003, now() - interval '30 days', 'Cup', 9000001, 'Zorblax United', 9000002, 'Quenby Rovers', 2, 2)`);
}

describe('assistant research tools', () => {
  beforeAll(seed);
  afterAll(async () => {
    await pool.query(`DELETE FROM past_results WHERE fixture_ext BETWEEN 8000001 AND 8000003`);
    await pool.query(`DELETE FROM insights_sync WHERE key IN ('team:9000001')`);
    await pool.query(`DELETE FROM matches WHERE league_id = $1`, [ids.lg]);
    await pool.query(`DELETE FROM teams WHERE league_id = $1`, [ids.lg]);
    await pool.query(`DELETE FROM leagues WHERE id = $1`, [ids.lg]);
  });

  it('declares every tool with a name, description and schema, and runs only declared ones', async () => {
    const names = TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of TOOLS) { expect(t.description!.length).toBeGreaterThan(20); expect(t.input_schema.type).toBe('object'); }
    const r = await runTool('drop_database', {}, ctx());
    expect(r.isError).toBe(true);
  });

  it('gives a team overview from our own data: table, form, scorers, next match and a pick card', async () => {
    const c = ctx();
    const r = await runTool('team_overview', { team: `Zorblax United ${stamp}` }, c);
    expect(r.isError).toBe(false);
    const o = JSON.parse(r.content);
    expect(o.leagueTable).toMatchObject({ position: 1, played: 10, points: 23 });
    expect(o.topScorersInLeague[0]).toContain('Ada Striker');
    expect(o.form).toMatchObject({ played: 3 });
    expect(o.upcomingMatches[0]).toMatchObject({ match: expect.stringContaining('Quenby Rovers'), tip: { label: expect.any(String), confidence: 71 } });
    expect([...c.cards.values()]).toHaveLength(1);
  });

  it('finds a team from part of its name and asks which one when it is ambiguous', async () => {
    const part = JSON.parse((await runTool('team_fixtures', { team: `zorblax` }, ctx())).content);
    expect(part.team).toContain('Zorblax');
    await pool.query(`INSERT INTO teams (name, sport, league_id, ext_id) VALUES ($1, 'football', $2, 9000003), ($3, 'football', $2, 9000004)`,
      [`Twinfield Town ${stamp}`, ids.lg, `Twinfield City ${stamp}`]);
    const amb = JSON.parse((await runTool('team_fixtures', { team: 'twinfield' }, ctx())).content);
    expect(amb.ambiguous).toBe(true);
    expect(amb.candidates).toHaveLength(2);
    const none = JSON.parse((await runTool('team_form', { team: 'No Such Club Anywhere' }, ctx())).content);
    expect(none.found).toBe(false);
  });

  it('reports form and head-to-head from stored results', async () => {
    const f = JSON.parse((await runTool('team_form', { team: `Zorblax United ${stamp}` }, ctx())).content);
    expect(f.recentGames[0]).toMatchObject({ opponent: 'Other FC', score: '3-1', result: 'W', venue: 'home' });
    const h = JSON.parse((await runTool('head_to_head', { team_a: `Zorblax United ${stamp}`, team_b: `Quenby Rovers ${stamp}` }, ctx())).content);
    expect(h).toMatchObject({ meetings: 1, draws: 1 });
  });

  it('shows a league table, scorers and a match prediction with every market', async () => {
    const l = JSON.parse((await runTool('league_info', { league: `AI Test League ${stamp}` }, ctx())).content);
    expect(l.table[0]).toContain('Zorblax United');
    expect(l.topScorers[0]).toContain('Ada Striker');
    const p = JSON.parse((await runTool('match_prediction', { home: `Zorblax United ${stamp}`, away: `Quenby Rovers ${stamp}` }, ctx())).content);
    expect(p.markets.map((m: any) => m.confidence).sort()).toEqual([58, 71]);
    const best = JSON.parse((await runTool('best_picks', { league: `AI Test League ${stamp}`, market: 'over 2.5', limit: 3 }, ctx())).content);
    expect(best.picks[0]).toMatchObject({ confidence: 58 });
  });

  it('says live data is unavailable instead of failing when no provider key is set', async () => {
    for (const tool of ['team_squad', 'team_injuries', 'team_transfers', 'team_stats']) {
      const r = JSON.parse((await runTool(tool, { team: `Zorblax United ${stamp}` }, ctx())).content);
      expect(r.available).toBe(false);
    }
  });

  it('turns bad input into an error result and never throws', async () => {
    const r = await runTool('team_overview', { team: 'x' }, ctx());
    expect(r.isError).toBe(true);
    expect((await runTool('best_picks', { market: 'not a market' }, ctx())).isError).toBe(false);
  });
});

/** A scripted stand-in for the Anthropic client: returns the queued responses in order and records each request. */
function fakeClient(script: any[]) {
  const calls: any[] = [];
  const client = { beta: { messages: { create: async (req: any) => { calls.push(JSON.parse(JSON.stringify(req))); return script.shift(); } } } };
  return { client: client as unknown as Anthropic, calls };
}
const text = (t: string) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: t }] });
const use = (name: string, input: object, id = 'tu_1') => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] });

describe('assistant tool loop', () => {
  it('runs the requested tool, hands the result back, and returns the final answer', async () => {
    const { client, calls } = fakeClient([use('track_record', {}), text('Accuracy is shown above.')]);
    const r = await generateReply({ question: 'How accurate are the picks?', history: [], client });
    expect(r).toMatchObject({ content: 'Accuracy is shown above.', source: 'claude' });
    expect(calls).toHaveLength(2);
    expect(calls[0].tools.map((t: any) => t.name)).toContain('team_overview');
    const back = calls[1].messages.at(-1).content[0];
    expect(back).toMatchObject({ type: 'tool_result', tool_use_id: 'tu_1', is_error: false });
    expect(() => JSON.parse(back.content)).not.toThrow();
  });

  it('stops asking for tools after the step limit and forces an answer', async () => {
    const script: any[] = Array.from({ length: 6 }, (_, i) => use('track_record', {}, `tu_${i}`));
    script.push(text('Here is what I have.'));
    const { client, calls } = fakeClient(script);
    const r = await generateReply({ question: 'keep researching', history: [], client });
    expect(r.content).toBe('Here is what I have.');
    expect(calls.at(-1).tool_choice).toEqual({ type: 'none' });
    expect(calls.slice(0, -1).every((c) => !c.tool_choice)).toBe(true);
  });

  it('falls back to the rule-based reply when the model call fails', async () => {
    const client = { beta: { messages: { create: async () => { throw new Error('boom'); } } } } as unknown as Anthropic;
    const r = await generateReply({ question: 'Which matches are on today?', history: [], client });
    expect(r.source).toBe('rules');
  });

  it('keeps working with no client at all', async () => {
    expect((await generateReply({ question: 'hello', history: [], client: null })).source).toBe('rules');
  });
});
