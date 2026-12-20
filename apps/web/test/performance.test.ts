import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, makeApp, makeMatch, pool, register, type App } from './helpers';

let app: App;
beforeAll(async () => { app = await makeApp(); });
afterAll(async () => { await app.close(); });

const get = (url: string, token?: string) => app.inject({ method: 'GET', url: `/api/v1${url}`, headers: token ? bearer(token) : {} });
const pro = async () => {
  const me = await register(app);
  await pool.query(`INSERT INTO subscriptions (user_id, plan_interval, status, source) VALUES ($1, 'monthly', 'active', 'admin')`, [me.user.id]);
  return me.accessToken;
};

async function settled(outcome: 'won' | 'lost', confidence: number, daysAgo: number, late = false) {
  const id = await makeMatch({ confidence });
  const kickoff = Date.now() - daysAgo * 86_400_000;
  await pool.query(`UPDATE matches SET status = 'ended', tip_outcome = $2, kickoff_at = $3, predicted_at = $4 WHERE id = $1`,
    [id, outcome, new Date(kickoff), new Date(kickoff + (late ? 3_600_000 : -3_600_000))]);
}

describe('performance analytics', () => {
  it('gives totals to everyone and breakdowns to Pro, counting only tips made before kickoff', async () => {
    await settled('won', 75, 2);
    await settled('lost', 65, 3);
    await settled('won', 70, 45);
    await settled('won', 90, 2, true); // published after kickoff: never counted

    const free = (await get('/stats/performance?days=30')).json();
    expect(free.summary).toMatchObject({ settled: 2, won: 1, statedAverage: 70 });
    expect(free.detail).toBeNull();
    expect((await get('/stats/performance?days=30', (await register(app)).accessToken)).json().detail).toBeNull();

    const full = (await get('/stats/performance?days=90', await pro())).json();
    expect(full.summary).toMatchObject({ settled: 3, won: 2 });
    expect(full.detail.bands.map((b: any) => [b.label, b.n, b.won])).toEqual([['60-69%', 1, 0], ['70-79%', 2, 2]]);
    expect(full.detail.markets.reduce((n: number, r: any) => n + r.n, 0)).toBe(3);
    expect(full.detail.weeks.reduce((n: number, r: any) => n + r.n, 0)).toBe(3);
    for (const w of full.detail.weeks) expect(new Date(`${w.week}T00:00:00Z`).getUTCDay()).toBe(1);
  });

  it('refuses periods it does not offer', async () => {
    expect((await get('/stats/performance?days=7')).statusCode).toBe(400);
  });

  it('shows odds movement to Pro only', async () => {
    const id = await makeMatch();
    for (const [at, implied] of [['2026-01-01T00:00:00.000Z', 50], ['2026-01-02T00:00:00.000Z', 55]] as const) {
      await pool.query(`INSERT INTO odds_history (match_id, market, odds, implied, books, captured_at) VALUES ($1, 'home_win', 1.9, $2, 3, $3)`, [id, implied, at]);
    }
    expect((await get(`/matches/${id}/analysis`)).json().movement).toBeNull();
    expect((await get(`/matches/${id}/analysis`, await pro())).json().movement.map((p: any) => p.implied)).toEqual([50, 55]);
  });
});

describe('public breakdown', () => {
  it('shows win rate by market and competition to everyone, without weekly or confidence detail', async () => {
    await settled('won', 75, 2);
    await settled('lost', 65, 3);
    const res = (await get('/stats/breakdown')).json();
    expect(res.days).toBe(90);
    expect(res.settled).toBeGreaterThanOrEqual(2);
    expect(res.markets.reduce((n: number, r: any) => n + r.n, 0)).toBe(res.settled);
    expect(res.leagues.length).toBeGreaterThan(0);
    expect(res).not.toHaveProperty('weeks');
    expect(res).not.toHaveProperty('bands');
  });
});
