import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNotifications, searchAlerts } from '../src/server/services/notifications';
import { bearer, makeApp, makeMatch, pool, register, type App } from './helpers';

let app: App;
beforeAll(async () => { app = await makeApp(); });
afterAll(async () => { await app.close(); });

const call = (method: string, url: string, token?: string, payload?: unknown) =>
  app.inject({ method, url: `/api/v1${url}`, payload, headers: token ? bearer(token) : {} });

async function upcoming(hours = 6) {
  const id = await makeMatch();
  await pool.query(`UPDATE matches SET kickoff_at = $2, predicted_at = now() WHERE id = $1`, [id, new Date(Date.now() + hours * 3_600_000)]);
  return id;
}
const teams = async (id: string) => (await pool.query(
  'SELECT m.home_team_id AS home, l.slug FROM matches m JOIN leagues l ON l.id = m.league_id WHERE m.id = $1', [id])).rows[0];
const kinds = async (token: string) => (await call('GET', '/notifications', token)).json().items.map((n: any) => n.kind).sort();

describe('favourites, preferences and saved matches', () => {
  it('need an account, check what is followed and drive the dashboard', async () => {
    expect((await call('GET', '/me/favourites')).statusCode).toBe(401);
    const u = (await register(app)).accessToken;
    const m = await upcoming();
    const { home, slug } = await teams(m);

    expect((await call('PUT', `/me/favourites/team/${home}`, u)).statusCode).toBe(204);
    expect((await call('PUT', `/me/favourites/team/${home}`, u)).statusCode).toBe(204); // twice is fine
    expect((await call('PUT', '/me/favourites/team/999999', u)).statusCode).toBe(404);
    expect((await call('PUT', '/me/favourites/team/1abc', u)).statusCode).toBe(404);
    expect((await call('PUT', '/me/favourites/market/nonsense', u)).statusCode).toBe(404);
    await call('PUT', `/me/favourites/league/${slug}`, u);
    await call('PUT', '/me/favourites/market/home_win', u);
    await call('PUT', '/me/favourites/sport/football', u);
    const fav = (await call('GET', '/me/favourites', u)).json();
    expect([fav.teams.length, fav.leagues.length, fav.markets, fav.sports]).toEqual([1, 1, ['home_win'], ['football']]);

    await call('PUT', `/me/saved/${m}`, u);
    await call('POST', `/me/viewed/${m}`, u);
    const d = (await call('GET', '/me/dashboard', u)).json();
    expect(d.saved.map((x: any) => x.id)).toEqual([m]);
    expect(d.recent.map((x: any) => x.id)).toEqual([m]);
    expect(d.followed.map((x: any) => x.id)).toContain(m);
    expect(d.markets.map((x: any) => x.matchId)).toContain(m);

    await call('DELETE', `/me/saved/${m}`, u);
    await call('DELETE', `/me/favourites/team/${home}`, u);
    expect((await call('GET', '/me/saved', u)).json().ids).toEqual([]);
    expect((await call('GET', '/me/favourites', u)).json().teams).toEqual([]);
  });

  it('keep preferences, changing only what is sent', async () => {
    const u = (await register(app)).accessToken;
    expect((await call('GET', '/me/preferences', u)).json()).toMatchObject({ hideOdds: false, notify: { kickoff: true, result: true } });
    await call('PATCH', '/me/preferences', u, { notify: { kickoff: false } });
    const p = (await call('PATCH', '/me/preferences', u, { hideOdds: true })).json();
    expect(p).toMatchObject({ hideOdds: true, notify: { kickoff: false, result: true } });
    expect((await call('PATCH', '/me/preferences', u, { notify: { nonsense: true } })).statusCode).toBe(400);
  });
});

describe('notifications', () => {
  it('arrive once for followed matches, respecting what was switched off', async () => {
    const all = (await register(app)).accessToken, quiet = (await register(app)).accessToken, off = (await register(app)).accessToken;
    const m = await upcoming(6);
    const { home } = await teams(m);
    for (const t of [all, quiet, off]) await call('PUT', `/me/favourites/team/${home}`, t);
    await call('PATCH', '/me/preferences', quiet, { notify: { favouriteFixture: false } });
    await call('PATCH', '/me', off, { notificationsEnabled: false });
    // predicted after the team was followed
    await pool.query(`UPDATE matches SET predicted_at = $2 WHERE id = $1`, [m, new Date(Date.now() + 1000)]);

    await createNotifications();
    await createNotifications();
    expect(await kinds(all)).toEqual(['prediction', 'soon']);
    expect(await kinds(quiet)).toEqual(['prediction']);
    expect(await kinds(off)).toEqual([]);

    await pool.query(`UPDATE matches SET status = 'ended', home_score = 2, away_score = 0, tip_outcome = 'won', kickoff_at = now() - interval '2 hours', updated_at = $2 WHERE id = $1`,
      [m, new Date(Date.now() + 1000)]);
    await pool.query(`INSERT INTO match_lineups (match_id, side, formation) VALUES ($1, 'home', '4-4-2')`, [m]);
    await createNotifications();
    const items = (await call('GET', '/notifications', all)).json().items;
    const result = items.find((n: any) => n.kind === 'result');
    expect(result.title).toContain('2-0');
    expect(result.body).toContain('came in');
    expect(result.href).toBe(`/matches/${m}`);

    expect((await call('GET', '/notifications/unread', all)).json().unread).toBe(3);
    await call('POST', '/notifications/read', all, { ids: [result.id] });
    expect((await call('GET', '/notifications/unread', all)).json().unread).toBe(2);
    await call('POST', '/notifications/read', all, {});
    expect((await call('GET', '/notifications/unread', all)).json().unread).toBe(0);
  });

  it('tell the owner when a slip is settled and when a saved search finds something new', async () => {
    const me = await register(app);
    await pool.query(`INSERT INTO subscriptions (user_id, plan_interval, status, source) VALUES ($1, 'monthly', 'active', 'admin')`, [me.user.id]);
    const m = await upcoming(30);
    await call('POST', '/slips', me.accessToken, { name: 'My slip', selections: [{ matchId: m, market: 'home_win' }] });
    await pool.query(`UPDATE slips SET status = 'won', updated_at = now() WHERE user_id = $1`, [me.user.id]);
    await call('POST', '/scanner/searches', me.accessToken, { name: 'Homes', filters: { market: 'home_win' }, notify: true });

    await createNotifications();
    expect(await searchAlerts()).toBe(1);
    const later = (hours: number) => Date.now() + hours * 3_600_000;
    expect(await searchAlerts(later(2))).toBe(0); // nothing new
    await upcoming(40);
    expect(await searchAlerts(later(2.5))).toBe(0); // looked at less than an hour before
    expect(await searchAlerts(later(4))).toBe(1);
    expect((await kinds(me.accessToken)).filter((k: string) => k !== 'scanner')).toEqual(['slip']);
    expect((await kinds(me.accessToken)).filter((k: string) => k === 'scanner')).toHaveLength(2);

    await pool.query(`UPDATE subscriptions SET status = 'expired' WHERE user_id = $1`, [me.user.id]);
    await upcoming(41);
    expect(await searchAlerts(later(6))).toBe(0);
  });
});
