import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { setAiClient } from '../src/server/services/llm';
import { readQuestion } from '../src/server/lib/scanQuestion';
import { dataQuality, window } from '../src/server/services/scanner';
import { bearer, makeApp, makeMatch, pool, register, type App } from './helpers';

let app: App;
afterEach(() => setAiClient(undefined));
afterAll(async () => { await app.close(); });

const call = (method: string, url: string, token?: string, payload?: unknown) =>
  app.inject({ method, url: `/api/v1${url}`, payload, headers: token ? bearer(token) : {} });

let ext = 500000;
/** An upcoming fixture tomorrow, with expected goals, odds and both teams' last six results. */
async function fixture(o: { confidence: number; xg: [number, number]; homeWins: number; goals: [number, number]; odds?: number; league?: string }) {
  const id = await makeMatch({ market: 'home_win', confidence: o.confidence });
  await pool.query(`UPDATE matches SET kickoff_at = now() + interval '1 day', home_xg = $2, away_xg = $3, model_inputs = $4, predicted_at = now() WHERE id = $1`,
    [id, o.xg[0], o.xg[1], JSON.stringify({ source: 'ratings', rho: 0, mu: 1.3, hfa: 1.1, home: { att: 1, def: 1, games: 30 }, away: { att: 1, def: 1, games: 30 } })]);
  if (o.league) await pool.query('UPDATE leagues SET name = $2 WHERE id = (SELECT league_id FROM matches WHERE id = $1)', [id, o.league]);
  const teams = (await pool.query('SELECT home_team_id AS h, away_team_id AS a FROM matches WHERE id = $1', [id])).rows[0];
  const h = ++ext, a = ++ext;
  await pool.query('UPDATE teams SET ext_id = $2 WHERE id = $1', [teams.h, h]);
  await pool.query('UPDATE teams SET ext_id = $2 WHERE id = $1', [teams.a, a]);
  // Six games each: the home side wins `homeWins` of its last five; every game ends with the given goals.
  for (let i = 0; i < 6; i++) {
    const won = i < o.homeWins;
    await pool.query(
      `INSERT INTO past_results (fixture_ext, played_at, league_name, home_ext, home_name, away_ext, away_name, hg, ag)
       VALUES ($1, $2, 'L', $3, 'H', $4, 'X', $5, $6)`,
      [++ext, new Date(Date.now() - (i + 1) * 7 * 86_400_000), h, ++ext, won ? o.goals[0] : 0, won ? o.goals[1] : 1]);
    await pool.query(
      `INSERT INTO past_results (fixture_ext, played_at, league_name, home_ext, home_name, away_ext, away_name, hg, ag)
       VALUES ($1, $2, 'L', $3, 'Y', $4, 'A', 1, 1)`, [++ext, new Date(Date.now() - (i + 1) * 7 * 86_400_000), ++ext, a]);
  }
  await pool.query(`INSERT INTO insights_sync (key) VALUES ($1), ($2)`, [`team:${h}`, `team:${a}`]);
  if (o.odds) await pool.query(`INSERT INTO match_odds (match_id, market, odds, bookmaker, implied, books) VALUES ($1, 'home_win', $2, 'B', 50, 4)`, [id, o.odds]);
  return id;
}

let strong: string, weak: string, token: string, free: string;
beforeAll(async () => {
  app = await makeApp();
  strong = await fixture({ confidence: 74, xg: [2.1, 1.0], homeWins: 5, goals: [3, 1], odds: 1.6, league: 'Alpha League' });
  weak = await fixture({ confidence: 55, xg: [1.0, 0.8], homeWins: 1, goals: [1, 0], league: 'Beta League' });
  const u = await register(app);
  await pool.query(`INSERT INTO subscriptions (user_id, plan_interval, status, source) VALUES ($1, 'monthly', 'active', 'admin')`, [u.user.id]);
  token = u.accessToken;
  free = (await register(app)).accessToken;
});

const ids = async (query: string, t?: string) => (await call('GET', `/scanner?${query}`, t)).json().items.map((r: any) => r.matchId);

describe('scanner', () => {
  it('lets anyone filter by probability, league, market and day, with real figures in the results', async () => {
    const res = await call('GET', '/scanner');
    expect(res.statusCode).toBe(200);
    const [first] = res.json().items;
    expect(first).toMatchObject({ matchId: strong, market: 'home_win', probability: 74, isTip: true, quality: 'high', xg: { home: 2.1, away: 1 } });
    expect(first.form.home).toMatchObject({ played: 6, wins5: 5 });
    expect(first.odds).toMatchObject({ price: 1.6, edge: 24 });

    expect(await ids('minProb=70')).toEqual([strong]);
    expect(await ids('maxProb=60')).toEqual([weak]);
    expect(await ids('market=btts_yes')).toEqual([]);
    // The fixtures kick off 24 hours from now, which is always tomorrow.
    expect(await ids('when=today')).toEqual([]);
    expect(await ids('when=tomorrow')).toEqual([strong, weak]);
    const league = (await call('GET', '/scanner/leagues')).json().items.find((l: any) => l.name === 'Beta League');
    expect(await ids(`league=${league.slug}`)).toEqual([weak]);
    expect((await call('GET', '/scanner?minProb=500')).statusCode).toBe(400);
  });

  it('keeps the advanced filters for Pro, whatever is sent', async () => {
    for (const q of ['minXg=2.5', 'quality=high', 'sort=edge', 'minHomeWins=3']) {
      for (const t of [undefined, free]) {
        const res = await call('GET', `/scanner?${q}`, t);
        expect(res.statusCode, q).toBe(403);
        expect(res.json().error.code).toBe('PRO_REQUIRED');
      }
    }
  });

  it('applies the advanced thresholds and counts fixtures it could not judge', async () => {
    expect(await ids('minXg=2.5', token)).toEqual([strong]);
    expect(await ids('maxXg=2', token)).toEqual([weak]);
    expect(await ids('minHomeWins=4', token)).toEqual([strong]);
    expect(await ids('minScored=2', token)).toEqual([]);
    expect(await ids('minBtts=60', token)).toEqual([strong]);
    expect(await ids('minOver25=30', token)).toEqual([strong]);
    expect(await ids('minHomeVenue=80', token)).toEqual([strong]);
    expect(await ids('sort=xg', token)).toEqual([strong, weak]);
    const byOdds = (await call('GET', '/scanner?minOdds=1.5', token)).json();
    expect(byOdds.items.map((r: any) => r.matchId)).toEqual([strong]);
    expect(byOdds.noData).toBe(1); // the other has no price
  });

  it('saves a search, runs it again and only its owner can touch it', async () => {
    expect((await call('POST', '/scanner/searches', free, { name: 'x', filters: {} })).statusCode).toBe(403);
    expect((await call('POST', '/scanner/searches', token, { name: 'x', filters: { colour: 'red' } })).statusCode).toBe(400);
    const made = (await call('POST', '/scanner/searches', token, { name: 'Strong homes', filters: { minProb: 70 }, notify: true })).json().search;
    expect((await call('GET', '/scanner/searches', token)).json().items[0]).toMatchObject({ name: 'Strong homes', filters: { minProb: 70 }, notify: true });
    const run = await call('POST', `/scanner/searches/${made.id}/run`, token);
    expect(run.json().items.map((r: any) => r.matchId)).toEqual([strong]);
    expect((await call('DELETE', `/scanner/searches/${made.id}`, free)).statusCode).toBe(404);
    expect((await call('PATCH', `/scanner/searches/${made.id}`, token, { notify: false })).json().search.notify).toBe(false);
    expect((await call('DELETE', `/scanner/searches/${made.id}`, token)).statusCode).toBe(204);
  });

  it('reads a sentence with Claude, drops values it made up, and falls back without it', async () => {
    expect((await call('POST', '/scanner/ask', free, { question: 'home wins over 70%' })).statusCode).toBe(403);

    const rules = (await call('POST', '/scanner/ask', token, { question: 'Home wins above 70% tomorrow in the Alpha League' })).json();
    expect(rules.source).toBe('rules');
    expect(rules.filters).toMatchObject({ market: 'home_win', minProb: 70, when: 'tomorrow' });
    expect(rules.filters.league).toBeTruthy();

    setAiClient({ beta: { messages: { create: async (req: any) => {
      expect(req.output_config.format.type).toBe('json_schema');
      return { stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 },
        content: [{ type: 'text', text: JSON.stringify({ market: 'over_2_5', minProb: 60, league: 'made-up', minXg: 99, unsupported: 'corners' }) }] };
    } } } } as any);
    const claude = (await call('POST', '/scanner/ask', token, { question: 'goals and corners' })).json();
    expect(claude).toEqual({ source: 'claude', unsupported: 'corners', filters: { market: 'over_2_5', minProb: 60 } });
  });
});

describe('scanner helpers', () => {
  it('read markets and thresholds from plain words', () => {
    expect(readQuestion('under 2.5 goals with at least 65% this week', [])).toEqual({ market: 'under_2_5', minProb: 65, when: 'week' });
    expect(readQuestion('both teams to score today, odds above 1.8', [])).toEqual({ market: 'btts_yes', when: 'today', minOdds: 1.8 });
  });

  it('judge data quality and local days', () => {
    expect(dataQuality({ source: 'form' }, null, null)).toBe('low');
    const now = Date.parse('2026-05-10T23:30:00Z');
    // Two hours ahead of UTC it is already the 11th, so "today" ends at 22:00 UTC on the 11th.
    expect(window('today', -120, now)).toEqual(['2026-05-10T23:30:00.000Z', '2026-05-11T22:00:00.000Z']);
    expect(window('tomorrow', 0, now)).toEqual(['2026-05-11T00:00:00.000Z', '2026-05-12T00:00:00.000Z']);
  });
});

describe('reading team-goal and first-half questions', () => {
  it('maps them to their own markets instead of the whole-match totals', () => {
    expect(readQuestion('home team over 1.5 goals today', []).market).toBe('home_over_1_5');
    expect(readQuestion('away team over 0.5', []).market).toBe('away_over_0_5');
    expect(readQuestion('first half over 0.5 goals', []).market).toBe('ht_over_0_5');
    expect(readQuestion('1st half over 1.5', []).market).toBe('ht_over_1_5');
    expect(readQuestion('over 1.5 goals', []).market).toBe('over_1_5');
  });
});

describe('reading corner questions', () => {
  it('maps a corner line to its market, and ignores lines we do not publish', () => {
    expect(readQuestion('over 9.5 corners today', []).market).toBe('corners_over_9_5');
    expect(readQuestion('corners over 10.5', []).market).toBe('corners_over_10_5');
    expect(readQuestion('10+ corners', []).market).toBe('corners_over_9_5');   // 10 or more is over 9.5
    expect(readQuestion('over 15.5 corners', []).market).toBeUndefined();
    expect(readQuestion('over 2.5 goals', []).market).toBe('over_2_5');         // no corners in the question: unchanged
  });
});

describe('reading first-half corner questions', () => {
  it('maps them to the first-half lines, not the full-match ones', () => {
    expect(readQuestion('first half corners over 4.5', []).market).toBe('ht_corners_over_4_5');
    expect(readQuestion('HT corners over 3.5 today', []).market).toBe('ht_corners_over_3_5');
    expect(readQuestion('1st half corners 6+', []).market).toBe('ht_corners_over_5_5');
    expect(readQuestion('over 9.5 corners', []).market).toBe('corners_over_9_5');
    expect(readQuestion('first half corners over 9.5', []).market).toBeUndefined();   // no such first-half line
  });
});
