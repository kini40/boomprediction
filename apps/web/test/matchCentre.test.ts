import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { env, setEnv } from '../src/server/env';
import { goalChances, scoreGrid, topScores } from '../src/server/lib/matchAnalysis';
import { footballMarketConfidence, scoreMatrix } from '../src/server/lib/predictor';
import { pruneOldData, RETENTION } from '../src/server/services/maintenance';
import { storeOdds } from '../src/server/services/odds';
import { bearer, makeApp, makeMatch, pool, register, type App } from './helpers';

let app: App;
beforeAll(async () => { app = await makeApp(); });
afterAll(async () => { vi.unstubAllGlobals(); await app.close(); });

const RATINGS = { source: 'ratings', rho: -0.03, mu: 1.35, hfa: 1.1, home: { att: 1.3, def: 0.8, games: 30 }, away: { att: 0.9, def: 1.2, games: 7 } };
async function predicted(opts: Parameters<typeof makeMatch>[0] = {}) {
  const id = await makeMatch(opts);
  await pool.query('UPDATE matches SET home_xg = 1.9, away_xg = 0.9, model_inputs = $2, predicted_at = now() WHERE id = $1', [id, JSON.stringify(RATINGS)]);
  return id;
}
const analysis = (id: string, token?: string) =>
  app.inject({ method: 'GET', url: `/api/v1/matches/${id}/analysis`, headers: token ? bearer(token) : {} });

describe('scoreline figures', () => {
  const m = scoreMatrix(1.9, 0.9, -0.03);
  const total = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

  it('are a probability distribution that agrees with the market figures', () => {
    expect(total(m.flat())).toBeCloseTo(1, 10);
    const homeWin = total(m.flatMap((row, h) => row.filter((_, a) => h > a)));
    expect(Math.round(homeWin * 100)).toBe(footballMarketConfidence(1.9, 0.9, -0.03).home_win);
  });

  it('list the likeliest scores first, and the grid plus the rest is the whole', () => {
    const top = topScores(m, 3);
    expect(top).toHaveLength(3);
    expect(top[0].pct).toBeGreaterThanOrEqual(top[1].pct);
    const grid = scoreGrid(m);
    expect(total(grid.cells.flat()) + grid.otherPct).toBeCloseTo(100, 0);
    expect(total(goalChances(m, 'home'))).toBeCloseTo(100, 0);
  });
});

describe('GET /matches/:id/analysis', () => {
  it('gives anyone the free analysis and never the Pro part', async () => {
    const id = await predicted();
    for (const token of [undefined, (await register(app)).accessToken]) {
      const res = await analysis(id, token);
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.xg).toEqual({ home: 1.9, away: 0.9 });
      expect(body.topScores).toHaveLength(3);
      expect(body.explanation.join(' ')).toContain('score 30% more than an average side');
      expect(body.explanation.join(' ')).toContain('only 7 matches');
      expect(body.pro).toBeNull();
      expect(res.body).not.toMatch(/"grid"|"ratings":\{/);
    }
  });

  it('adds the grid and ratings for an active plan and takes them away when it lapses', async () => {
    const id = await predicted();
    const user = await register(app);
    await pool.query(`INSERT INTO subscriptions (user_id, plan_interval, status, source) VALUES ($1, 'monthly', 'active', 'admin')`, [user.user.id]);
    const pro = (await analysis(id, user.accessToken)).json().pro;
    expect(pro.grid.cells).toHaveLength(6);
    expect(pro.ratings.home).toEqual(RATINGS.home);
    await pool.query(`UPDATE subscriptions SET current_period_end = now() - interval '1 minutes' WHERE user_id = $1`, [user.user.id]);
    expect((await analysis(id, user.accessToken)).json().pro).toBeNull();
  });

  it('answers 401 to a bad token, so the app renews it instead of showing a member the free page', async () => {
    expect((await analysis(await predicted(), 'not-a-token')).statusCode).toBe(401);
  });

  it('says which markets came in once a match has ended, and gives nothing it does not have', async () => {
    const id = await makeMatch({ status: 'ended', home: 2, away: 1 });
    const body = (await analysis(id)).json();
    expect(body.results).toMatchObject({ home_win: true, draw: false, over_2_5: true, btts_no: false });
    expect(body).toMatchObject({ xg: null, topScores: [], explanation: [], table: null, injuries: null, pro: null });
    expect((await analysis('00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
  });

  it('lists each side’s players from the competition’s scoring chart, best first', async () => {
    const id = await predicted();
    const m = (await pool.query('SELECT league_id, home_team_id FROM matches WHERE id = $1', [id])).rows[0];
    for (const [name, goals] of [['Second', 3], ['First', 9]]) {
      await pool.query('INSERT INTO scorers (league_id, team_id, player_name, goals, assists) VALUES ($1,$2,$3,$4,1)', [m.league_id, m.home_team_id, name, goals]);
    }
    const { scorers } = (await analysis(id)).json();
    expect(scorers.home.map((p: any) => p.name)).toEqual(['First', 'Second']);
    expect(scorers.away).toEqual([]);
  });

  it('places both teams in the league table', async () => {
    const id = await predicted();
    const m = (await pool.query('SELECT league_id, home_team_id, away_team_id FROM matches WHERE id = $1', [id])).rows[0];
    for (const [team, points] of [[m.home_team_id, 10], [m.away_team_id, 25]]) {
      await pool.query('INSERT INTO standings (league_id, team_id, played, points) VALUES ($1,$2,12,$3)', [m.league_id, team, points]);
    }
    expect((await analysis(id)).json().table).toEqual({
      teams: 2, home: { position: 2, played: 12, points: 10 }, away: { position: 1, played: 12, points: 25 },
    });
  });
});

describe('team news', () => {
  const calls: string[] = [];
  beforeAll(() => {
    setEnv({ ...env(), API_FOOTBALL_KEY: 'test-key' });
    vi.stubGlobal('fetch', async (input: URL) => {
      calls.push(new URL(input).search);
      return Response.json({ errors: [], paging: { total: 1 }, response: [
        { team: { id: 41 }, player: { name: 'A. Keeper', type: 'Missing Fixture', reason: 'Knee Injury' } },
        { team: { id: 42 }, player: { name: 'B. Winger', type: 'Questionable', reason: 'Knock' } },
        { team: { id: 999 }, player: { name: 'Stranger', type: 'Missing Fixture' } },
      ] });
    });
  });

  async function fixture(hoursAway: number, ext: number) {
    const id = await predicted();
    const m = (await pool.query('SELECT home_team_id, away_team_id FROM matches WHERE id = $1', [id])).rows[0];
    // provider ids are unique per team
    await pool.query('UPDATE teams SET ext_id = NULL WHERE ext_id IN (41, 42)');
    await pool.query('UPDATE teams SET ext_id = 41 WHERE id = $1', [m.home_team_id]);
    await pool.query('UPDATE teams SET ext_id = 42 WHERE id = $1', [m.away_team_id]);
    await pool.query('UPDATE matches SET ext_id = $2, kickoff_at = $3 WHERE id = $1', [id, ext, new Date(Date.now() + hoursAway * 3_600_000)]);
    return id;
  }

  it('is downloaded once for a match near kickoff and split by side', async () => {
    const id = await fixture(20, 7001);
    const first = (await analysis(id)).json().injuries;
    expect(first.items).toEqual([
      { side: 'away', player: 'B. Winger', kind: 'doubtful', reason: 'Knock', photo: null },
      { side: 'home', player: 'A. Keeper', kind: 'out', reason: 'Knee Injury', photo: null },
    ]);
    await analysis(id);
    expect(calls).toHaveLength(1);
  });

  it('says nothing when the provider refuses, and does not ask again at once', async () => {
    const id = await fixture(20, 7003);
    calls.length = 0;
    vi.stubGlobal('fetch', async (input: URL) => {
      calls.push(new URL(input).search);
      return Response.json({ errors: { requests: 'You have reached the request limit for the day' }, response: [] });
    });
    expect((await analysis(id)).json().injuries).toBeNull();
    expect((await analysis(id)).json().injuries).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('is not asked for when kickoff is days away', async () => {
    calls.length = 0;
    expect((await analysis(await fixture(24 * 6, 7002))).json().injuries).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe('odds history', () => {
  const rows = async (id: string) => (await pool.query('SELECT odds FROM odds_history WHERE match_id = $1 ORDER BY captured_at', [id])).rows.map((r) => r.odds);
  const quote = (best: number) => ({ home_win: { best, bookmaker: 'Book', implied: 50, books: 3 } });

  it('records a price only when it changes, and is dropped with the other details of old matches', async () => {
    const id = await makeMatch({ status: 'ended', home: 1, away: 0 });
    await storeOdds(id, quote(1.9));
    await storeOdds(id, quote(1.9));
    await new Promise((r) => setTimeout(r, 5));
    await storeOdds(id, quote(2.1));
    expect(await rows(id)).toEqual([1.9, 2.1]);
    await pool.query(`UPDATE matches SET kickoff_at = now() - interval '${RETENTION.matchDetailDays + 1} days' WHERE id = $1`, [id]);
    await pruneOldData();
    expect(await rows(id)).toEqual([]);
  });
});
