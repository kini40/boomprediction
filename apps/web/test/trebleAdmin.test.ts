import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, makeApp, pool, register, registerAdmin, type App } from './helpers';
import { resetTrebleCache, weekendDayOf, weekendDays } from '../src/server/services/trebles';

describe('weekend days', () => {
  it('finds the coming Saturday and Sunday, today included', () => {
    const fri = weekendDays(new Date('2026-12-18T10:00:00Z'));
    expect(fri.map((d) => [d.id, d.date])).toEqual([['saturday', '2026-12-19'], ['sunday', '2026-12-20']]);
    expect(fri[0]).toMatchObject({ from: '2026-12-19T00:00:00.000Z', to: '2026-12-20T00:00:00.000Z' });
    // on a Saturday the Saturday is today; on a Sunday the Saturday is next week
    expect(weekendDays(new Date('2026-12-19T23:00:00Z')).map((d) => d.date)).toEqual(['2026-12-19', '2026-12-20']);
    expect(weekendDays(new Date('2026-12-20T09:00:00Z')).map((d) => d.date)).toEqual(['2026-12-26', '2026-12-20']);
    expect(weekendDays(new Date('2026-12-18T10:00:00Z'), 1).map((d) => d.date)).toEqual(['2026-12-26', '2026-12-27']);
  });

  it('knows which dates are a Saturday or Sunday', () => {
    expect(weekendDayOf('2026-12-19')).toMatchObject({ id: 'saturday', day: 'Saturday' });
    expect(weekendDayOf('2026-12-20')).toMatchObject({ id: 'sunday', to: '2026-12-21T00:00:00.000Z' });
    expect(weekendDayOf('2026-12-21')).toBeNull();      // a Monday
    expect(weekendDayOf('2026-02-30')).toBeNull();      // not a real date
    expect(weekendDayOf('soon')).toBeNull();
  });
});

describe('weekend trebles and doubles an admin can edit', () => {
  let app: App, admin: string, member: string;
  const [sat, sun] = weekendDays();
  let seq = 0;

  /** A football match kicking off on `date` at `hour` UTC, with the model's confidence and the bookmakers' price for each market given. */
  async function fixture(date: string, hour: number, markets: Record<string, [confidence: number, price: number]> = {}, sport = 'football') {
    seq++;
    const league = (await pool.query(`INSERT INTO leagues (slug, name, sport) VALUES ($1,$2,$3) RETURNING id`, [`tb-${seq}-${Date.now()}`, `Treble League ${seq}`, sport])).rows[0].id;
    const team = async (name: string) => (await pool.query(`INSERT INTO teams (name, sport, league_id) VALUES ($1,$2,$3) RETURNING id`, [`${name} ${seq}-${Date.now()}`, sport, league])).rows[0].id;
    const home = await team('Home'), away = await team('Away');
    const id = (await pool.query(
      `INSERT INTO matches (sport, league_id, home_team_id, away_team_id, kickoff_at, status, analysis_status) VALUES ($1,$2,$3,$4,$5,'upcoming','picked') RETURNING id`,
      [sport, league, home, away, `${date}T${String(hour).padStart(2, '0')}:00:00.000Z`])).rows[0].id as string;
    for (const [market, [confidence, price]] of Object.entries(markets)) {
      await pool.query(`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1,$2,$3,false)`, [id, market, confidence]);
      await pool.query(`INSERT INTO match_odds (match_id, market, odds, bookmaker, implied, books) VALUES ($1,$2,$3,'TestBook',$4,5)`, [id, market, price, 100 / price]);
    }
    return id;
  }
  const put = (date: string, payload: unknown, token = admin) => app.inject({ method: 'PUT', url: `/api/v1/admin/trebles/${date}`, headers: bearer(token), payload });
  const leg = (matchId: string, market: string, price: number) => ({ matchId, market, price });
  const shown = async () => { resetTrebleCache(); return (await app.inject({ method: 'GET', url: '/api/v1/trebles' })).json().items as any[]; };
  const adminDay = async (date: string) => (await app.inject({ method: 'GET', url: '/api/v1/admin/trebles', headers: bearer(admin) })).json().days.find((d: any) => d.date === date);

  beforeAll(async () => { app = await makeApp(); admin = (await registerAdmin(app)).accessToken; member = (await register(app)).accessToken; });
  afterAll(async () => { await app.close(); });
  beforeEach(async () => { await pool.query('DELETE FROM treble_cards'); resetTrebleCache(); });

  it('is for admins only', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/trebles' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/trebles', headers: bearer(member) })).statusCode).toBe(403);
    expect((await put(sun.date, { mode: 'hidden' }, member)).statusCode).toBe(403);
    expect((await app.inject({ method: 'DELETE', url: `/api/v1/admin/trebles/${sun.date}`, headers: bearer(member) })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: `/api/v1/admin/trebles/${sun.date}/matches`, headers: bearer(member) })).statusCode).toBe(403);
  });

  it('shows the automatic treble until an admin replaces it', async () => {
    const ids = [await fixture(sun.date, 12, { btts_yes: [70, 1.6] }), await fixture(sun.date, 14, { btts_yes: [66, 1.7] }), await fixture(sun.date, 16, { btts_yes: [64, 1.65] })];
    const auto = (await shown()).find((t) => t.id === 'sunday');
    expect(auto).toMatchObject({ custom: false, title: null, market: 'BTTS' });
    expect(auto.legs.map((l: any) => l.matchId)).toEqual(ids);
    expect((await adminDay(sun.date))).toMatchObject({ mode: 'auto', legs: [] });
    expect((await adminDay(sun.date)).auto.legs).toHaveLength(3);
  });

  it('shows a custom treble with the admin\'s own legs, prices and headline', async () => {
    const a = await fixture(sat.date, 17, { home_win: [72, 1.9] });
    const b = await fixture(sat.date, 12, { over_2_5: [61, 1.85] });
    const c = await fixture(sat.date, 15, { btts_yes: [58, 1.7] });
    const r = await put(sat.date, { mode: 'custom', title: 'My Saturday Multiple', legs: [leg(a, 'home_win', 2.1), leg(b, 'over_2_5', 1.85), leg(c, 'btts_yes', 1.72)] });
    expect(r.statusCode).toBe(200);
    expect(r.json().days[0]).toMatchObject({ mode: 'custom', title: 'My Saturday Multiple', missing: false });

    const t = (await shown()).find((x) => x.id === 'saturday');
    expect(t).toMatchObject({ custom: true, title: 'My Saturday Multiple', market: 'Mixed', league: null });
    expect(t.legs.map((l: any) => l.matchId)).toEqual([b, c, a]);                      // in kick-off order
    expect(t.legs.map((l: any) => l.price)).toEqual([1.85, 1.72, 2.1]);                // the admin's prices, not the bookmakers'
    expect(t.odds).toBe(Math.round(1.85 * 1.72 * 2.1 * 100) / 100);
    expect(t.chance).toBe(Math.round(0.61 * 0.58 * 0.72 * 1000) / 10);
    // the admin screen compares with what the bookmakers offer now
    const day = await adminDay(sat.date);
    expect(day.legs.find((l: any) => l.matchId === a)).toMatchObject({ price: 2.1, livePrice: 1.9, confidence: 72 });
  });

  it('allows a double, and a market the model has not rated (no confidence, no combined chance)', async () => {
    const a = await fixture(sun.date, 13, { home_win: [70, 1.5] });
    const b = await fixture(sun.date, 15);                                              // no predictions at all
    const r = await put(sun.date, { mode: 'custom', legs: [leg(a, 'home_win', 1.5), leg(b, 'away_win', 3.2)] });
    expect(r.statusCode).toBe(200);
    const t = (await shown()).find((x) => x.id === 'sunday');
    expect(t.legs).toHaveLength(2);
    expect(t).toMatchObject({ custom: true, title: null, odds: 4.8, chance: null });
    expect(t.legs[1]).toMatchObject({ market: 'away_win', confidence: null, price: 3.2 });
  });

  it('keeps the same market name when every leg is the same kind of bet', async () => {
    const a = await fixture(sat.date, 12), b = await fixture(sat.date, 14);
    await put(sat.date, { mode: 'custom', legs: [leg(a, 'btts_yes', 1.8), leg(b, 'btts_yes', 1.9)] });
    expect((await shown()).find((x) => x.id === 'saturday')).toMatchObject({ market: 'BTTS', title: null });
  });

  it('rejects cards that do not make sense, saying why', async () => {
    const a = await fixture(sat.date, 12), b = await fixture(sat.date, 14), c = await fixture(sat.date, 16), d = await fixture(sat.date, 18);
    const onSunday = await fixture(sun.date, 14);
    const bad = async (date: string, payload: unknown, status: number, text: RegExp) => {
      const r = await put(date, payload);
      expect(r.statusCode, JSON.stringify(payload)).toBe(status);
      expect(r.json().error.message).toMatch(text);
    };
    await bad(sat.date, { mode: 'custom', legs: [leg(a, 'home_win', 2)] }, 400, /two legs/);
    await bad(sat.date, { mode: 'custom', legs: [leg(a, 'home_win', 2), leg(b, 'home_win', 2), leg(c, 'home_win', 2), leg(d, 'home_win', 2)] }, 400, /three legs/);
    await bad(sat.date, { mode: 'custom', legs: [leg(a, 'home_win', 2), leg(a, 'over_2_5', 2)] }, 400, /different match/);
    await bad(sat.date, { mode: 'custom', legs: [leg(a, 'home_win', 2), leg(onSunday, 'home_win', 2)] }, 400, /does not kick off on Saturday/);
    await bad(sat.date, { mode: 'custom', legs: [leg(a, 'home_win', 1), leg(b, 'home_win', 2)] }, 400, /above 1\.00/);
    await bad(sat.date, { mode: 'custom', legs: [leg(a, 'home_win', 2), leg(b, 'made_up', 2)] }, 400, /market/);
    await bad(sat.date, { mode: 'custom', legs: [leg(a, 'home_win', 2), { matchId: 'nope', market: 'home_win', price: 2 }] }, 400, /match/);
    await bad(sat.date, { mode: 'custom', legs: [leg(a, 'home_win', 2), leg('00000000-0000-4000-8000-000000000000', 'home_win', 2)] }, 404, /no longer exists/);
    await bad('2026-12-21', { mode: 'hidden' }, 400, /Saturday or Sunday/);                // a Monday
    await bad('2026-12-12', { mode: 'hidden' }, 400, /over/);                              // last week
    await bad(weekendDays(new Date(Date.now() + 90 * 86_400_000))[0].date, { mode: 'hidden' }, 400, /too far/);
    expect((await put('next-week', { mode: 'hidden' })).statusCode).toBe(400);
    expect((await put(sat.date, { mode: 'something' })).statusCode).toBe(400);
    expect((await pool.query('SELECT count(*)::int AS n FROM treble_cards')).rows[0].n).toBe(0);   // none of that was saved
  });

  it('only takes football', async () => {
    const f = await fixture(sat.date, 12), other = await fixture(sat.date, 14, {}, 'basketball');
    const r = await put(sat.date, { mode: 'custom', legs: [leg(f, 'home_win', 2), leg(other, 'home_win', 2)] });
    expect(r.statusCode).toBe(400);
    expect(r.json().error.message).toMatch(/football/);
  });

  it('hides a day, goes back to the automatic pick, and replaces an earlier card when saved again', async () => {
    const ids = [await fixture(sat.date, 12, { btts_yes: [70, 1.6] }), await fixture(sat.date, 14, { btts_yes: [66, 1.7] }), await fixture(sat.date, 16, { btts_yes: [64, 1.65] })];
    expect((await shown()).some((t) => t.id === 'saturday')).toBe(true);

    expect((await put(sat.date, { mode: 'hidden' })).statusCode).toBe(200);
    expect((await shown()).some((t) => t.id === 'saturday')).toBe(false);
    expect(await adminDay(sat.date)).toMatchObject({ mode: 'hidden', legs: [] });
    expect((await adminDay(sat.date)).auto).not.toBeNull();                              // the automatic pick is still there to go back to

    expect((await put(sat.date, { mode: 'custom', title: 'First', legs: [leg(ids[0], 'btts_yes', 1.6), leg(ids[1], 'btts_yes', 1.7)] })).statusCode).toBe(200);
    expect((await put(sat.date, { mode: 'custom', title: 'Second', legs: [leg(ids[1], 'btts_yes', 1.7), leg(ids[2], 'btts_yes', 1.65), leg(ids[0], 'btts_yes', 1.6)] })).statusCode).toBe(200);
    expect((await shown()).find((t) => t.id === 'saturday')).toMatchObject({ title: 'Second', custom: true });
    expect((await pool.query(`SELECT count(*)::int AS n FROM treble_cards WHERE day = $1`, [sat.date])).rows[0].n).toBe(1);

    expect((await app.inject({ method: 'DELETE', url: `/api/v1/admin/trebles/${sat.date}`, headers: bearer(admin) })).statusCode).toBe(204);
    expect((await shown()).find((t) => t.id === 'saturday')).toMatchObject({ custom: false, title: null });
    expect(await adminDay(sat.date)).toMatchObject({ mode: 'auto' });
  });

  it('shows no card, and flags it for the admin, when a match in a custom card has been removed', async () => {
    const a = await fixture(sun.date, 12), b = await fixture(sun.date, 15);
    await put(sun.date, { mode: 'custom', legs: [leg(a, 'home_win', 2), leg(b, 'home_win', 2)] });
    expect((await shown()).some((t) => t.id === 'sunday')).toBe(true);
    await pool.query('DELETE FROM matches WHERE id = $1', [b]);
    expect((await shown()).some((t) => t.id === 'sunday')).toBe(false);
    expect(await adminDay(sun.date)).toMatchObject({ mode: 'custom', missing: true });
  });

  it('lists the day\'s matches with the model\'s ratings and the prices, for building legs', async () => {
    const id = await fixture(sat.date, 13, { btts_yes: [63, 1.72] });
    await fixture(sun.date, 13, { btts_yes: [63, 1.72] });
    const r = await app.inject({ method: 'GET', url: `/api/v1/admin/trebles/${sat.date}/matches`, headers: bearer(admin) });
    expect(r.statusCode).toBe(200);
    const items = r.json().items as any[];
    expect(items.map((m) => m.id)).toContain(id);
    expect(items.every((m) => m.kickoffAt.startsWith(sat.date))).toBe(true);            // only that day
    expect(items.find((m) => m.id === id).markets).toEqual([{ market: 'btts_yes', label: expect.any(String), confidence: 63, price: 1.72 }]);
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/trebles/2026-12-21/matches', headers: bearer(admin) })).statusCode).toBe(400);
  });
});
