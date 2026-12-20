import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { quote, type Leg } from '../src/server/lib/slip';
import { settleSlips } from '../src/server/services/slips';
import { bearer, makeApp, makeMatch, pool, register, type App } from './helpers';

let app: App;
beforeAll(async () => { app = await makeApp(); });
afterAll(async () => { await app.close(); });

const call = (method: string, url: string, token?: string, payload?: unknown) =>
  app.inject({ method, url: `/api/v1${url}`, payload, headers: token ? bearer(token) : {} });

const leg = (matchId: string, market: Leg['market'], probability: number, odds: number | null = 2): Leg =>
  ({ matchId, market, probability, odds, home: 'H', away: 'A', model: { xg: [1.6, 1.1], rho: -0.03 } });

describe('slip arithmetic', () => {
  it('multiplies selections from different matches, with odds and hypothetical returns', () => {
    const q = quote([leg('1', 'home_win', 60, 1.5), leg('2', 'over_2_5', 50, 2)], 10);
    expect(q.combinedProbability).toBe(30);
    expect(q.combinedOdds).toBe(3);
    expect(q.returns).toEqual({ stake: 10, payout: 30, profit: 20 });
    expect(q.warnings).toEqual([]);
  });

  it('does not multiply selections from one match, and never exceeds the least likely one', () => {
    const q = quote([leg('1', 'home_win', 55), leg('1', 'over_1_5', 75)], 10);
    expect(q.warnings[0].kind).toBe('correlated');
    expect(q.combinedProbability).toBeGreaterThan(55 * 0.75);
    expect(q.combinedProbability).toBeLessThanOrEqual(55);
    expect(q.combinedOdds).toBeNull();
    expect(q.returns).toBeNull();
    // one selection implied by the other changes nothing
    expect(quote([leg('1', 'home_win', 55), leg('1', 'home_or_draw', 80)]).combinedProbability).toBe(55);
  });

  it('says when selections cannot happen together, or cannot be judged together', () => {
    const no = quote([leg('1', 'home_win', 55), leg('1', 'away_win', 25)]);
    expect(no.combinedProbability).toBe(0);
    expect(no.warnings[0].kind).toBe('contradiction');
    const unknown = quote([{ ...leg('1', 'home_win', 55), model: null }, { ...leg('1', 'over_1_5', 75), model: null }]);
    expect(unknown.combinedProbability).toBeNull();
    expect(unknown.warnings[0].kind).toBe('no_joint');
    expect(quote([leg('1', 'home_win', 60, null), leg('2', 'draw', 30)]).combinedOdds).toBeNull();
  });
});

async function upcoming(confidence = 64, odds: number | null = 1.8) {
  const id = await makeMatch({ market: 'home_win', confidence });
  await pool.query(`UPDATE matches SET kickoff_at = now() + interval '1 day', home_xg = 1.7, away_xg = 1.0, model_inputs = $2 WHERE id = $1`,
    [id, JSON.stringify({ source: 'form', rho: -0.03 })]);
  await pool.query(`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1, 'over_1_5', 72, false)`, [id]);
  if (odds) await pool.query(`INSERT INTO match_odds (match_id, market, odds, bookmaker, implied, books) VALUES ($1, 'home_win', $2, 'B', 50, 3)`, [id, odds]);
  return id;
}
const finish = (id: string, home: number, away: number) =>
  pool.query(`UPDATE matches SET status = 'ended', home_score = $2, away_score = $3, kickoff_at = now() - interval '2 hours' WHERE id = $1`, [id, home, away])
    .then(() => pool.query(`UPDATE slip_selections SET kickoff_at = now() - interval '2 hours' WHERE match_id = $1`, [id]));

async function pro() {
  const u = await register(app);
  await pool.query(`INSERT INTO subscriptions (user_id, plan_interval, status, source) VALUES ($1, 'monthly', 'active', 'admin')`, [u.user.id]);
  return u.accessToken;
}

describe('slips API', () => {
  it('prices a slip for anyone, and refuses unknown, started or repeated selections', async () => {
    const id = await upcoming();
    const sel = { matchId: id, market: 'home_win' };
    const res = await call('POST', '/slips/quote', undefined, { selections: [sel], stake: 5 });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ combinedProbability: 64, combinedOdds: 1.8, returns: { payout: 9, profit: 4 } });
    expect(res.json().selections[0]).toMatchObject({ label: 'Home Win', probability: 64, outcome: 'pending' });
    expect((await call('POST', '/slips/quote', undefined, { selections: [sel, sel] })).json().error.code).toBe('DUPLICATE');
    expect((await call('POST', '/slips/quote', undefined, { selections: [{ matchId: id, market: 'draw' }] })).json().error.code).toBe('UNKNOWN_SELECTION');
    await finish(id, 1, 0);
    expect((await call('POST', '/slips/quote', undefined, { selections: [sel] })).json().error.code).toBe('STARTED');
  });

  it('saves, edits and deletes only for the owner, and locks once a match starts', async () => {
    const a = await upcoming(), b = await upcoming(70, 1.5);
    const u = (await register(app)).accessToken, other = (await register(app)).accessToken;
    expect((await call('POST', '/slips', undefined, { name: 's', selections: [{ matchId: a, market: 'home_win' }] })).statusCode).toBe(401);
    const made = (await call('POST', '/slips', u, { name: 'Saturday', stake: 10, selections: [{ matchId: a, market: 'home_win' }] })).json().slip;
    expect(made).toMatchObject({ name: 'Saturday', status: 'pending', editable: true, combinedOdds: 1.8 });

    const edited = await call('PUT', `/slips/${made.id}`, u, { name: 'Two legs', stake: 10, selections: [{ matchId: a, market: 'home_win' }, { matchId: b, market: 'home_win' }] });
    expect(edited.json().slip).toMatchObject({ name: 'Two legs', combinedOdds: 2.7, combinedProbability: 44.8 });
    expect((await call('PUT', `/slips/${made.id}`, other, { name: 'x', selections: [{ matchId: a, market: 'home_win' }] })).statusCode).toBe(404);
    expect((await call('DELETE', `/slips/${made.id}`, other)).statusCode).toBe(404);
    expect((await call('GET', '/slips', other)).json().items).toEqual([]);

    // the saved figures stay as they were even when the model changes its mind
    await pool.query('UPDATE match_predictions SET confidence = 30 WHERE match_id = $1', [a]);
    expect((await call('GET', '/slips', u)).json().items[0].selections[0].probability).toBe(64);

    await finish(a, 2, 0);
    const locked = await call('PUT', `/slips/${made.id}`, u, { name: 'x', selections: [{ matchId: b, market: 'home_win' }] });
    expect(locked.json().error.code).toBe('LOCKED');
    expect((await call('DELETE', `/slips/${made.id}`, u)).statusCode).toBe(204);
  });

  it('marks results: won only when every selection is, lost as soon as one is', async () => {
    const a = await upcoming(), b = await upcoming(), c = await upcoming();
    const u = (await register(app)).accessToken;
    const save = async (name: string, ids: string[]) => (await call('POST', '/slips', u, { name, selections: ids.map((matchId) => ({ matchId, market: 'home_win' })) })).json().slip;
    await save('both win', [a, b]);
    await save('one loses', [a, c]);

    await finish(a, 2, 0);
    let items = (await call('GET', '/slips', u)).json().items;
    expect(items.map((s: any) => s.status)).toEqual(['pending', 'pending']);

    await finish(b, 1, 0);
    await finish(c, 0, 0);
    expect(await settleSlips()).toBeGreaterThan(0);
    items = (await call('GET', '/slips', u)).json().items;
    const by = Object.fromEntries(items.map((s: any) => [s.name, s]));
    expect(by['both win'].status).toBe('won');
    expect(by['one loses'].status).toBe('lost');
    expect(by['one loses'].selections.map((s: any) => [s.outcome, s.score])).toEqual([['won', '2-0'], ['lost', '0-0']]);
    expect(await settleSlips()).toBe(0);
  });

  it('shares a slip without the stake or the owner, until sharing stops', async () => {
    const a = await upcoming();
    const me = await register(app);
    const slip = (await call('POST', '/slips', me.accessToken, { name: 'Shared', stake: 250, selections: [{ matchId: a, market: 'home_win' }] })).json().slip;
    const { token } = (await call('POST', `/slips/${slip.id}/share`, me.accessToken)).json();
    expect((await call('POST', `/slips/${slip.id}/share`, me.accessToken)).json().token).toBe(token);
    const open = await call('GET', `/shared/slips/${token}`);
    expect(open.json().slip.name).toBe('Shared');
    expect(open.body).not.toMatch(/:250[,}\]]|"stake"|"returns"/);
    expect(open.body).not.toContain(me.user.id);
    await call('DELETE', `/slips/${slip.id}/share`, me.accessToken);
    expect((await call('GET', `/shared/slips/${token}`)).statusCode).toBe(404);
  });
});

describe('accumulator and risk analysis', () => {
  it('are Pro', async () => {
    const free = (await register(app)).accessToken;
    expect((await call('POST', '/ai/accumulator', free, { legs: 3 })).statusCode).toBe(403);
    expect((await call('POST', '/ai/risk', free, { selections: [{ matchId: await upcoming(), market: 'home_win' }] })).statusCode).toBe(403);
  });

  it('builds from the highest probabilities with enough data, one per match, promising nothing', async () => {
    const token = await pro();
    await pool.query(`UPDATE matches SET status = 'ended' WHERE status = 'upcoming'`);
    const good = [await upcoming(81), await upcoming(78)];
    const thin = await upcoming(90); // no rated games and no stored form
    for (const id of good) await pool.query('UPDATE matches SET model_inputs = $2 WHERE id = $1',
      [id, JSON.stringify({ source: 'ratings', rho: 0, mu: 1.3, hfa: 1.1, home: { att: 1, def: 1, games: 30 }, away: { att: 1, def: 1, games: 30 } })]);

    const res = (await call('POST', '/ai/accumulator', token, { legs: 3, minProbability: 70 })).json();
    expect(res.picks.map((p: any) => p.matchId)).toEqual(good);
    expect(res.picks.map((p: any) => p.matchId)).not.toContain(thin);
    expect(res.note).toContain('Only 2');
    expect(res.quote.combinedProbability).toBe(63.2);
    expect(res.explanation).toContain('None of them is certain');
    expect((await call('POST', '/ai/accumulator', token, { legs: 3, minProbability: 95 })).json().picks).toEqual([]);
  });

  it('lists the reasons a selection is risky and never calls one safe', async () => {
    const token = await pro();
    const shaky = await upcoming(48, 3.5);
    await pool.query(`UPDATE match_odds SET implied = 25 WHERE match_id = $1`, [shaky]);
    await pool.query(`INSERT INTO match_injuries (match_id, side, player, kind) VALUES ($1, 'home', 'P', 'out')`, [shaky]);
    const res = (await call('POST', '/ai/risk', token, { selections: [{ matchId: shaky, market: 'home_win' }] })).json();
    expect(res.level).toBe('high');
    const reasons = res.selections[0].reasons.join(' ');
    expect(reasons).toContain('fail about 52 times in 100');
    expect(reasons).toContain('bookmakers rate it much less likely');
    expect(reasons).toContain('1 player is listed as out');
    expect(JSON.stringify(res)).not.toMatch(/\bsafe\b|guaranteed/i);

    const best = (await call('POST', '/ai/risk', token, { selections: [{ matchId: await upcoming(85, 1.2), market: 'home_win' }] })).json();
    expect(['moderate', 'elevated', 'high']).toContain(best.level);
  });
});

describe('slips with a corners selection', () => {
  const slipOn = async (market: string) => {
    const id = await upcoming();
    await pool.query(`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1, $2, 60, false)`, [id, market]);
    const u = (await register(app)).accessToken;
    const slip = (await call('POST', '/slips', u, { name: 'corners', selections: [{ matchId: id, market }] })).json().slip;
    expect(slip.status).toBe('pending');
    return { id, u };
  };
  const status = async (u: string) => (await call('GET', '/slips', u)).json().items[0].status;

  it('waits for the corners after the final whistle, then settles from them', async () => {
    const { id, u } = await slipOn('corners_over_9_5');
    await finish(id, 1, 0);
    expect(await settleSlips()).toBe(0);                 // the match is over but its corners are not in yet
    expect(await status(u)).toBe('pending');
    await pool.query('UPDATE matches SET corners_home = 7, corners_away = 4 WHERE id = $1', [id]);
    expect(await settleSlips()).toBe(1);
    expect(await status(u)).toBe('won');
  });

  it('settles a losing line, and voids a leg whose corners never came', async () => {
    const lost = await slipOn('corners_over_11_5');
    await finish(lost.id, 1, 0);
    await pool.query('UPDATE matches SET corners_home = 5, corners_away = 5 WHERE id = $1', [lost.id]);
    await settleSlips();
    expect(await status(lost.u)).toBe('lost');

    const never = await slipOn('corners_over_9_5');
    await finish(never.id, 1, 0);
    await pool.query(`UPDATE slip_selections SET kickoff_at = now() - interval '3 days' WHERE match_id = $1`, [never.id]);
    await settleSlips();
    expect(await status(never.u)).toBe('void');
  });
});

describe('slips with a 1st-half corners selection', () => {
  it('waits for the half figures, then settles from them', async () => {
    const id = await upcoming();
    await pool.query(`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1, 'ht_corners_over_4_5', 55, false)`, [id]);
    const u = (await register(app)).accessToken;
    await call('POST', '/slips', u, { name: 'half corners', selections: [{ matchId: id, market: 'ht_corners_over_4_5' }] });
    const status = async () => (await call('GET', '/slips', u)).json().items[0].status;
    await finish(id, 1, 0);
    await pool.query('UPDATE matches SET corners_home = 7, corners_away = 4 WHERE id = $1', [id]);   // full-match corners alone are no help
    expect(await settleSlips()).toBe(0);
    expect(await status()).toBe('pending');
    await pool.query('UPDATE matches SET corners_ht_home = 3, corners_ht_away = 2 WHERE id = $1', [id]);
    expect(await settleSlips()).toBe(1);
    expect(await status()).toBe('won');
  });
});
