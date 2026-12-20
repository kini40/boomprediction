import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { env, setEnv } from '../src/server/env';
import { pruneOldData } from '../src/server/services/maintenance';
import { setAiClient, unsupportedClaim } from '../src/server/services/llm';
import { bearer, makeApp, makeMatch, pool, register, type App } from './helpers';

let app: App;
let base: ReturnType<typeof env>;
beforeAll(async () => { app = await makeApp(); base = env(); });
// Each test has its own site-wide allowance.
beforeEach(async () => { await pool.query('DELETE FROM ai_usage'); });
afterEach(() => { setAiClient(undefined); setEnv(base); });
afterAll(async () => { await app.close(); });

const call = (method: string, url: string, token?: string, payload?: unknown) =>
  app.inject({ method, url: `/api/v1${url}`, payload, headers: token ? bearer(token) : {} });

async function member() {
  const u = await register(app);
  await pool.query(`INSERT INTO subscriptions (user_id, plan_interval, status, source) VALUES ($1, 'monthly', 'active', 'admin')`, [u.user.id]);
  return u;
}

async function fixture() {
  const id = await makeMatch({ market: 'home_win', confidence: 64 });
  await pool.query('UPDATE matches SET home_xg = 1.8, away_xg = 1.0, model_inputs = $2, predicted_at = now() WHERE id = $1',
    [id, JSON.stringify({ source: 'form', rho: -0.03 })]);
  return id;
}

/** A stand-in for Claude that always answers with `text`. */
const fakeClaude = (text: string, seen: any[] = []) => ({
  beta: { messages: { create: async (req: any) => { seen.push(req); return { stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 900, output_tokens: 80 } }; } } },
}) as any;

const analyse = (matchId: string, token: string) => call('POST', '/ai/reports', token, { kind: 'analysis', matchId });

describe('match reports', () => {
  it('need a Pro plan', async () => {
    const id = await fixture();
    expect((await call('POST', '/ai/reports', undefined, { kind: 'analysis', matchId: id })).statusCode).toBe(401);
    const free = await register(app);
    const res = await analyse(id, free.accessToken);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('PRO_REQUIRED');
    expect((await pool.query('SELECT count(*) AS n FROM ai_usage')).rows[0].n).toBe(0);
  });

  it('are built from stored figures, say what is missing and work without an AI key', async () => {
    const id = await fixture();
    const u = await member();
    const res = await analyse(id, u.accessToken);
    expect(res.statusCode).toBe(200);
    const { content } = res.json().report;
    expect(content.assessmentSource).toBe('rules');
    const all = content.sections.flatMap((s: any) => s.lines).join(' ');
    expect(all).toContain('64%');
    expect(all).toContain('Expected goals');
    expect(all).toContain('No settled tips of this type');
    expect(content.sections.find((s: any) => s.heading === 'Model estimates').kind).toBe('estimate');
    expect(content.missing.join(' ')).toContain('No bookmaker prices');
    expect(content.missing.join(' ')).toContain('Injuries and suspensions have not been checked');
    expect(content.missing.join(' ')).toContain('No recent results');
  });

  it('use Claude’s wording only when it adds no figure and no promise', async () => {
    const id = await fixture();
    const u = await member();
    const seen: any[] = [];

    setAiClient(fakeClaude('The model leans to the home side at 64%, expecting 1.80 goals for them.', seen));
    const good = (await analyse(id, u.accessToken)).json().report.content;
    expect(good.assessmentSource).toBe('claude');
    expect(good.assessment).toContain('64%');
    expect(seen[0].messages[0].content).toContain('64%');
    expect(seen[0].system).toContain('Use only the facts');

    for (const text of ['The home side win this 82% of the time.', 'This is a guaranteed winner at 64%.']) {
      setAiClient(fakeClaude(text));
      const c = (await analyse(id, u.accessToken)).json().report.content;
      expect(c.assessmentSource).toBe('rules');
      expect(c.assessment).not.toContain('82%'); // the bare digits can turn up in the timestamped team names
      expect(c.assessment).not.toContain('guaranteed');
    }
  });

  it('are listed, shared by link, unshared and deleted only by their owner', async () => {
    const id = await fixture();
    const u = await member(), other = await member();
    const report = (await analyse(id, u.accessToken)).json().report;

    expect((await call('GET', '/ai/reports', u.accessToken)).json().items).toHaveLength(1);
    expect((await call('GET', '/ai/reports', other.accessToken)).json().items).toHaveLength(0);
    expect((await call('GET', `/ai/reports/${report.id}`, other.accessToken)).statusCode).toBe(404);
    expect((await call('POST', `/ai/reports/${report.id}/share`, other.accessToken)).statusCode).toBe(404);

    const { token } = (await call('POST', `/ai/reports/${report.id}/share`, u.accessToken)).json();
    const open = await call('GET', `/shared/reports/${token}`);
    expect(open.statusCode).toBe(200);
    expect(open.body).not.toContain(u.user.id);
    expect(open.body).not.toContain(u.email);

    expect((await call('DELETE', `/ai/reports/${report.id}/share`, u.accessToken)).statusCode).toBe(204);
    expect((await call('GET', `/shared/reports/${token}`)).statusCode).toBe(404);
    expect((await call('DELETE', `/ai/reports/${report.id}`, other.accessToken)).statusCode).toBe(404);
    expect((await call('DELETE', `/ai/reports/${report.id}`, u.accessToken)).statusCode).toBe(204);
  });

  it('can still be read after the plan ends, but no new ones made', async () => {
    const id = await fixture();
    const u = await member();
    const report = (await analyse(id, u.accessToken)).json().report;
    await pool.query(`UPDATE subscriptions SET status = 'expired' WHERE user_id = $1`, [u.user.id]);
    expect((await call('GET', `/ai/reports/${report.id}`, u.accessToken)).statusCode).toBe(200);
    expect((await analyse(id, u.accessToken)).statusCode).toBe(403);
  });
});

describe('team comparison', () => {
  it('finds teams by name and compares two of them', async () => {
    const teamId = async (name: string, ext: number) => (await pool.query(
      `INSERT INTO teams (name, sport, ext_id) VALUES ($1, 'football', $2) RETURNING id`, [name, ext])).rows[0].id;
    const a = await teamId('Zephyr Rovers', 990001), b = await teamId('Zephyr United', 990002);
    await pool.query(
      `INSERT INTO past_results (fixture_ext, played_at, league_name, home_ext, home_name, away_ext, away_name, hg, ag)
       VALUES (880001, now() - interval '7 days', 'Test', 990001, 'Zephyr Rovers', 990002, 'Zephyr United', 3, 1)`);
    await pool.query(`INSERT INTO insights_sync (key) VALUES ('team:990001'), ('team:990002')`);

    const found = await call('GET', '/teams?q=zephyr');
    expect(found.json().items.map((t: any) => t.name)).toEqual(['Zephyr Rovers', 'Zephyr United']);

    const u = await member();
    expect((await call('POST', '/ai/reports', u.accessToken, { kind: 'comparison', homeTeamId: a, awayTeamId: a })).statusCode).toBe(400);
    const res = await call('POST', '/ai/reports', u.accessToken, { kind: 'comparison', homeTeamId: a, awayTeamId: b });
    expect(res.statusCode).toBe(200);
    const text = res.json().report.content.sections.flatMap((s: any) => s.lines).join(' ');
    expect(text).toContain('Zephyr Rovers, last 1: 1 won, 0 drawn, 0 lost');
    expect(text).toContain('Zephyr Rovers won 1, 0 drawn, Zephyr United won 0');
  });
});

describe('AI limits', () => {
  it('stop at the daily allowance, even for requests sent together', async () => {
    setEnv({ ...base, AI_DAILY_LIMIT_PRO: '3' } as any);
    const id = await fixture();
    const pro = await member();

    const codes = (await Promise.all(Array.from({ length: 6 }, () => analyse(id, pro.accessToken)))).map((r) => r.statusCode);
    expect(codes.filter((c) => c === 200)).toHaveLength(3);
    expect(codes.filter((c) => c === 429)).toHaveLength(3);
    expect((await call('GET', '/ai/usage', pro.accessToken)).json()).toMatchObject({ used: 3, limit: 3 });
    // chat draws on the same allowance
    expect((await call('POST', '/ai/chat', pro.accessToken, { message: 'hello' })).statusCode).toBe(429);
  });

  it('stop for everyone at the site-wide cap, and record what was used', async () => {
    setEnv({ ...base, AI_DAILY_LIMIT_TOTAL: '1' } as any);
    const id = await fixture();
    const a = await member(), b = await member();
    setAiClient(fakeClaude('The model expects a home win at 64%.'));
    expect((await analyse(id, a.accessToken)).statusCode).toBe(200);
    expect((await analyse(id, b.accessToken)).statusCode).toBe(429);
    expect((await pool.query('SELECT kind, source, input_tokens, output_tokens FROM ai_usage')).rows)
      .toEqual([{ kind: 'analysis', source: 'claude', input_tokens: 900, output_tokens: 80 }]);

    await pool.query(`UPDATE ai_usage SET created_at = now() - interval '91 days'`);
    await pruneOldData();
    expect((await pool.query('SELECT count(*) AS n FROM ai_usage')).rows[0].n).toBe(0);
  });
});

describe('unsupportedClaim', () => {
  const facts = 'Home win: 64%. Expected goals 1.80.';
  it('allows repeated figures and denials, not new figures or promises', () => {
    expect(unsupportedClaim('64% is not guaranteed; 1.80 goals.', facts)).toBeNull();
    expect(unsupportedClaim('Roughly 65% likely.', facts)).toContain('65');
    expect(unsupportedClaim('A banker.', facts)).toContain('promise');
    expect(unsupportedClaim('This is the safest bet today.', facts)).toContain('promise');
  });
});
