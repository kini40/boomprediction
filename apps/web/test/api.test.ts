import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool, sql } from './helpers';
import { bearer, makeApp, makeMatch, multipart, register, registerAdmin, type App } from './helpers';

let app: App;
beforeAll(async () => { app = await makeApp(); });
afterAll(async () => { await app.close(); });

const post = (url: string, payload: unknown, token?: string) =>
  app.inject({ method: 'POST', url: `/api/v1${url}`, payload: payload as any, headers: token ? bearer(token) : {} });

describe('auth', () => {
  it('registers, rejects duplicates and weak passwords', async () => {
    const u = await register(app);
    expect(u.accessToken).toBeTruthy();
    expect(u.user).toMatchObject({ isPro: false, role: 'user' });

    const dup = await post('/auth/register', { name: 'Dup', email: u.email.toUpperCase(), password: 'Passw0rd!x' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('EMAIL_TAKEN');

    const weak = await post('/auth/register', { name: 'Weak', email: 'weak@test.dev', password: 'short' });
    expect(weak.statusCode).toBe(400);
    expect(weak.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('logs in with the same error for a bad password and an unknown email', async () => {
    const u = await register(app);
    expect((await post('/auth/login', { email: u.email, password: u.password })).statusCode).toBe(200);
    const bad = await post('/auth/login', { email: u.email, password: 'wrong-password' });
    const none = await post('/auth/login', { email: 'nobody@test.dev', password: 'wrong-password' });
    expect(bad.statusCode).toBe(401);
    expect(none.statusCode).toBe(401);
    expect(bad.json().error).toEqual(none.json().error);
  });

  it('rotates refresh tokens and revokes the whole family when an old one is replayed', async () => {
    const u = await register(app);
    const r1 = await post('/auth/refresh', { refreshToken: u.refreshToken });
    expect(r1.statusCode).toBe(200);
    const next = r1.json().refreshToken;
    const replay = await post('/auth/refresh', { refreshToken: u.refreshToken });
    expect(replay.statusCode).toBe(401);
    // the replay killed the rotated token too
    expect((await post('/auth/refresh', { refreshToken: next })).statusCode).toBe(401);
  });

  it('rejects missing/garbage bearer tokens', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/me' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/v1/me', headers: bearer('nope') })).statusCode).toBe(401);
  });

  it('OTP sign-in works once, and a code locks after 5 wrong guesses', async () => {
    const u = await register(app);
    const req = await post('/auth/otp/request', { email: u.email });
    expect(req.statusCode).toBe(202);
    const code = req.json().devCode as string;
    expect(code).toMatch(/^\d{4}$/);
    const wrong = code === '0000' ? '1111' : '0000';
    for (let i = 0; i < 4; i++) expect((await post('/auth/otp/verify', { email: u.email, code: wrong })).statusCode).toBe(400);
    const ok = await post('/auth/otp/verify', { email: u.email, code });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().accessToken).toBeTruthy();
    expect((await post('/auth/otp/verify', { email: u.email, code })).statusCode).toBe(400); // single use

    const v = await register(app);
    const code2 = (await post('/auth/otp/request', { email: v.email })).json().devCode as string;
    const bad = code2 === '0000' ? '1111' : '0000';
    for (let i = 0; i < 5; i++) await post('/auth/otp/verify', { email: v.email, code: bad });
    expect((await post('/auth/otp/verify', { email: v.email, code: code2 })).statusCode).toBe(400); // locked out

    // unknown emails look identical (no enumeration)
    const ghost = await post('/auth/otp/request', { email: 'ghost@test.dev' });
    expect(ghost.statusCode).toBe(202);
    expect(ghost.json().devCode).toBeUndefined();
  });
});

describe('password reset', () => {
  it('lets someone choose a new password once, and signs them out everywhere', async () => {
    const u = await register(app);
    const asked = await post('/auth/password/forgot', { email: u.email });
    expect(asked.statusCode).toBe(202);
    const token = asked.json().devToken as string;
    expect(token.length).toBeGreaterThan(20);

    expect((await post('/auth/password/reset', { token, password: 'short' })).statusCode).toBe(400);
    expect((await post('/auth/password/reset', { token: 'x'.repeat(43), password: 'Brand-new-pass1' })).statusCode).toBe(400);
    expect((await post('/auth/password/reset', { token, password: 'Brand-new-pass1' })).statusCode).toBe(204);

    expect((await post('/auth/login', { email: u.email, password: u.password })).statusCode).toBe(401); // old password is gone
    expect((await post('/auth/login', { email: u.email, password: 'Brand-new-pass1' })).statusCode).toBe(200);
    expect((await post('/auth/refresh', { refreshToken: u.refreshToken })).statusCode).toBe(401); // old sessions are signed out
    expect((await post('/auth/password/reset', { token, password: 'Another-pass-22' })).statusCode).toBe(400); // single use
  });

  it('does not reveal whether an account exists, and an expired link fails', async () => {
    const ghost = await post('/auth/password/forgot', { email: 'ghost@test.dev' });
    expect(ghost.statusCode).toBe(202);
    expect(ghost.json().devToken).toBeUndefined();

    const u = await register(app);
    const token = (await post('/auth/password/forgot', { email: u.email })).json().devToken as string;
    await sql(`UPDATE password_resets SET expires_at = '2000-01-01T00:00:00.000Z' WHERE user_id = $1`, [u.user.id]);
    expect((await post('/auth/password/reset', { token, password: 'Brand-new-pass1' })).statusCode).toBe(400);
  });
});

describe('Pro gating (Talk To AI)', () => {
  it('blocks free users server-side and unlocks/locks immediately on admin grant/revoke', async () => {
    const admin = await registerAdmin(app);
    const u = await register(app);

    expect((await post('/ai/chat', { message: 'hi' })).statusCode).toBe(401);
    const blocked = await post('/ai/chat', { message: 'Which matches are on today?' }, u.accessToken);
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().error.code).toBe('PRO_REQUIRED');
    expect((await app.inject({ method: 'GET', url: '/api/v1/ai/conversations', headers: bearer(u.accessToken) })).statusCode).toBe(403);

    const grant = await app.inject({ method: 'POST', url: `/api/v1/admin/users/${u.user.id}/pro`, payload: { interval: 'monthly' }, headers: bearer(admin.accessToken) });
    expect(grant.statusCode).toBe(200);
    expect(grant.json().isPro).toBe(true);

    await makeMatch({ market: 'home_win', confidence: 77 });
    const ok = await post('/ai/chat', { message: 'Which teams have the highest AI confidence today?' }, u.accessToken);
    expect(ok.statusCode).toBe(200);
    const body = ok.json();
    expect(body.reply.role).toBe('assistant');
    expect(body.reply.content.length).toBeGreaterThan(10);
    expect(body.conversationId).toBeTruthy();

    // the same token (issued before the grant) is locked out again right after a revoke
    const revoke = await app.inject({ method: 'DELETE', url: `/api/v1/admin/users/${u.user.id}/pro`, headers: bearer(admin.accessToken) });
    expect(revoke.json().isPro).toBe(false);
    expect((await post('/ai/chat', { message: 'again' }, u.accessToken)).statusCode).toBe(403);
  });

  it("won't let one user read or continue another user's conversation", async () => {
    const admin = await registerAdmin(app);
    const a = await register(app), b = await register(app);
    for (const x of [a, b]) await app.inject({ method: 'POST', url: `/api/v1/admin/users/${x.user.id}/pro`, payload: {}, headers: bearer(admin.accessToken) });
    const chat = await post('/ai/chat', { message: 'hello' }, a.accessToken);
    const id = chat.json().conversationId;
    expect((await app.inject({ method: 'GET', url: `/api/v1/ai/conversations/${id}`, headers: bearer(b.accessToken) })).statusCode).toBe(404);
    expect((await post('/ai/chat', { message: 'hijack', conversationId: id }, b.accessToken)).statusCode).toBe(404);
  });

  it('does not mistake 3-letter team codes inside ordinary words for a team mention', async () => {
    const admin = await registerAdmin(app);
    const u = await register(app);
    await app.inject({ method: 'POST', url: `/api/v1/admin/users/${u.user.id}/pro`, payload: {}, headers: bearer(admin.accessToken) });
    const m = await makeMatch({ status: 'upcoming' });
    await pool.query(`UPDATE teams SET short_name = 'CHE' WHERE id = (SELECT home_team_id FROM matches WHERE id = $1)`, [m]);
    const r = await post('/ai/chat', { message: 'Which matches are on today?' }, u.accessToken);
    expect(r.json().reply.content).not.toContain('what I have on that');
  });

  it('has no free trial: a new account is not Pro and cannot start one', async () => {
    const u = await register(app);
    expect((await post('/subscription/trial', { interval: 'monthly' }, u.accessToken)).statusCode).toBe(404);
    const me = await app.inject({ method: 'GET', url: '/api/v1/me', headers: bearer(u.accessToken) });
    expect(me.json().user).toMatchObject({ isPro: false, subscription: null });
  });

  it('an expired plan no longer unlocks the chat', async () => {
    const u = await register(app);
    await pool.query(`INSERT INTO subscriptions (user_id, plan_interval, status, source, current_period_end) VALUES ($1, 'monthly', 'active', 'payment', now() - interval '1 minutes')`, [u.user.id]);
    expect((await post('/ai/chat', { message: 'hi' }, u.accessToken)).statusCode).toBe(403);
    const me = await app.inject({ method: 'GET', url: '/api/v1/me', headers: bearer(u.accessToken) });
    expect(me.json().user.subscription.status).toBe('expired');
  });
});

describe('admin protection', () => {
  it('denies normal users and anonymous callers on every admin route family', async () => {
    const u = await register(app);
    for (const url of ['/admin/kpis', '/admin/posts', '/admin/matches', '/admin/users', '/admin/model-stats']) {
      expect((await app.inject({ method: 'GET', url: `/api/v1${url}` })).statusCode).toBe(401);
      expect((await app.inject({ method: 'GET', url: `/api/v1${url}`, headers: bearer(u.accessToken) })).statusCode).toBe(403);
    }
    expect((await post('/admin/media', {}, u.accessToken)).statusCode).toBe(403);
  });

  it('demotion applies immediately even to a still-valid token', async () => {
    const a = await registerAdmin(app);
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/kpis', headers: bearer(a.accessToken) })).statusCode).toBe(200);
    await pool.query(`UPDATE users SET role = 'user' WHERE id = $1`, [a.user.id]);
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/kpis', headers: bearer(a.accessToken) })).statusCode).toBe(403);
  });
});

describe('matches & tips manager', () => {
  it('lets an editor set a tip on any market, including the newer ones the model has not published for the match', async () => {
    const admin = await registerAdmin(app);
    const id = await makeMatch({ status: 'ended', home: 2, away: 0, market: 'home_win', confidence: 70 });
    const h = bearer(admin.accessToken);
    await pool.query('UPDATE matches SET ht_home_score = 1, ht_away_score = 0, corners_home = 7, corners_away = 3, corners_ht_home = 3, corners_ht_away = 2 WHERE id = $1', [id]);
    const put = (market: string, confidence = 60) => app.inject({ method: 'PUT', url: `/api/v1/admin/matches/${id}/tip`, headers: h, payload: { market, confidence } });
    // 2-0 (1-0 at the break), 10 corners (5 before it)
    for (const [market, outcome] of [
      ['home_over_1_5', 'won'], ['away_over_0_5', 'lost'], ['ht_over_0_5', 'won'],
      ['corners_over_9_5', 'won'], ['corners_over_10_5', 'lost'],
      ['ht_corners_over_4_5', 'won'], ['ht_corners_over_5_5', 'lost'],
    ] as const) {
      const r = await put(market);
      expect(r.statusCode, market).toBe(200);
      expect(r.json().match.tip.market).toBe(market);
      expect(r.json().match.tip.outcome, market).toBe(outcome);
    }
    // a market with no stored confidence needs one
    expect((await app.inject({ method: 'PUT', url: `/api/v1/admin/matches/${id}/tip`, headers: h, payload: { market: 'home_over_0_5' } })).statusCode).toBe(400);
    // still exactly one selected market
    expect((await pool.query('SELECT count(*)::int AS n FROM match_predictions WHERE match_id = $1 AND is_selected', [id])).rows[0].n).toBe(1);
  });

  it('settles the tip from the final score and re-settles when the score changes', async () => {
    const admin = await registerAdmin(app);
    const id = await makeMatch({ status: 'live', home: 0, away: 0, market: 'home_win', confidence: 70 });
    const h = bearer(admin.accessToken);

    // switch tip + confidence
    const tip = await app.inject({ method: 'PUT', url: `/api/v1/admin/matches/${id}/tip`, headers: h, payload: { market: 'over_2_5', confidence: 81 } });
    expect(tip.statusCode).toBe(200);
    expect(tip.json().match.tip).toMatchObject({ market: 'over_2_5', confidence: 81, outcome: 'pending' });

    // finish 2-2 -> over 2.5 wins
    const end = await app.inject({ method: 'PATCH', url: `/api/v1/admin/matches/${id}`, headers: h, payload: { status: 'ended', homeScore: 2, awayScore: 2 } });
    expect(end.json().match.tip.outcome).toBe('won');
    // correct the score to 1-0 -> now lost
    const fix = await app.inject({ method: 'PATCH', url: `/api/v1/admin/matches/${id}`, headers: h, payload: { homeScore: 1, awayScore: 0 } });
    expect(fix.json().match.tip.outcome).toBe('lost');
    // manual override
    const man = await app.inject({ method: 'PUT', url: `/api/v1/admin/matches/${id}/tip`, headers: h, payload: { outcome: 'pending' } });
    expect(man.json().match.tip.outcome).toBe('pending');

    // exactly one selected market per match
    const sel = await pool.query('SELECT count(*)::int AS n FROM match_predictions WHERE match_id = $1 AND is_selected', [id]);
    expect(sel.rows[0].n).toBe(1);
  });

  it('shows bookmaker odds next to the tip and each market, and leaves unpriced markets alone', async () => {
    const id = await makeMatch({ status: 'upcoming', market: 'home_win', confidence: 60 });
    await pool.query(`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1,'over_2_5',55,false)`, [id]);
    await pool.query(
      `INSERT INTO match_odds (match_id, market, odds, bookmaker, implied, books) VALUES ($1,'home_win',2.10,'Bet365',50.0,6)`, [id]);

    const res = await app.inject({ method: 'GET', url: `/api/v1/matches/${id}` });
    const m = res.json().match;
    // model 60% vs bookmakers 50%: +10 points; 0.60 x 2.10 - 1 = +26% expected return at the best price
    expect(m.tip.odds).toMatchObject({ price: 2.1, bookmaker: 'Bet365', implied: 50, books: 6, edge: 10, value: 26 });
    expect(m.markets.find((x: any) => x.market === 'home_win').odds.price).toBe(2.1);
    expect(m.markets.find((x: any) => x.market === 'over_2_5').odds).toBeNull();

    // the list endpoint carries the same numbers
    const list = await app.inject({ method: 'GET', url: `/api/v1/matches?limit=500` });
    expect(list.json().items.find((x: any) => x.id === id).tip.odds.price).toBe(2.1);

    // odds go away with the match
    await pool.query('DELETE FROM matches WHERE id = $1', [id]);
    expect((await pool.query('SELECT 1 FROM match_odds WHERE match_id = $1', [id])).rowCount).toBe(0);
  });

  it('validates input', async () => {
    const admin = await registerAdmin(app);
    const h = bearer(admin.accessToken);
    const bb = await makeMatch({ sport: 'basketball' });
    const badMarket = await app.inject({ method: 'PUT', url: `/api/v1/admin/matches/${bb}/tip`, headers: h, payload: { market: 'over_2_5', confidence: 60 } });
    expect(badMarket.statusCode).toBe(400);
    const m = await makeMatch({ status: 'live', home: 1, away: 0 });
    const noScores = await app.inject({ method: 'PATCH', url: `/api/v1/admin/matches/${m}`, headers: h, payload: { status: 'ended', homeScore: null } });
    expect(noScores.statusCode).toBe(400);
    const range = await app.inject({ method: 'PUT', url: `/api/v1/admin/matches/${m}/tip`, headers: h, payload: { confidence: 120 } });
    expect(range.statusCode).toBe(400);
  });

  it('reports 30-day accuracy from settled picks', async () => {
    await makeMatch({ status: 'ended', home: 3, away: 0, market: 'home_win' });
    await makeMatch({ status: 'ended', home: 0, away: 1, market: 'home_win' });
    await pool.query(`UPDATE matches SET tip_outcome = CASE WHEN home_score > away_score THEN 'won' ELSE 'lost' END WHERE status = 'ended' AND tip_outcome = 'pending'`);
    const r = (await app.inject({ method: 'GET', url: '/api/v1/stats/accuracy' })).json();
    expect(r.picks30d).toBeGreaterThanOrEqual(2);
    expect(r.accuracy30d).toBeGreaterThan(0);
    expect(r.accuracy30d).toBeLessThan(100);
  });
});

describe('match venue and change date (used by the match page and the sitemap)', () => {
  const ref = async (id: string) => (await app.inject({ method: 'GET', url: `/api/v1/matches/ref/${id.slice(0, 8)}` })).json().match;

  it('shows the ground stored for the match, or the home club\'s latest ground, or none', async () => {
    const first = await makeMatch();
    expect((await ref(first)).venue).toBeNull(); // nothing known for this club yet
    await pool.query(`UPDATE matches SET venue_name = 'Test Park', venue_city = 'Testville' WHERE id = $1`, [first]);
    expect((await ref(first)).venue).toEqual({ name: 'Test Park', city: 'Testville' });
    // A later match of the same home club with no ground of its own gets the club's.
    const home = (await pool.query('SELECT home_team_id, away_team_id, league_id FROM matches WHERE id = $1', [first])).rows[0];
    const second = (await pool.query(
      `INSERT INTO matches (sport, league_id, home_team_id, away_team_id, kickoff_at) VALUES ('football', $1, $2, $3, now() + interval '7 days') RETURNING id`,
      [home.league_id, home.home_team_id, home.away_team_id])).rows[0].id as string;
    expect((await ref(second)).venue).toEqual({ name: 'Test Park', city: 'Testville' });
  });

  it('dates a page by its prediction or result, not by the sync that touched it', async () => {
    const id = await makeMatch();
    await pool.query(`UPDATE matches SET created_at = '2026-01-01T00:00:00.000Z', updated_at = '2026-06-01T00:00:00.000Z', predicted_at = '2026-01-02T00:00:00.000Z', kickoff_at = '2026-01-03T20:00:00.000Z' WHERE id = $1`, [id]);
    expect((await ref(id)).changedAt).toBe('2026-01-02T00:00:00.000Z');          // upcoming: its latest prediction
    await pool.query(`UPDATE matches SET status = 'ended', home_score = 1, away_score = 0 WHERE id = $1`, [id]);
    expect((await ref(id)).changedAt).toBe('2026-01-03T20:00:00.000Z');          // ended: the match itself
  });
});

describe('blog CMS', () => {
  const html = `<h2>Heading</h2><p>Hello <strong>bold</strong> <u>u</u> <a href="javascript:alert(1)">bad</a> <a href="https://ok.example/x">good</a></p>
<script>alert(1)</script><img src="x" onerror="alert(1)"><img src="https://cdn.example/a.png" onerror="alert(2)" alt="a">
<blockquote>quote</blockquote><ul><li>one</li></ul><iframe src="https://evil"></iframe>`;

  it('sanitizes rich text, hides drafts, counts reads once per day', async () => {
    const admin = await registerAdmin(app);
    const h = bearer(admin.accessToken);
    const created = await app.inject({ method: 'POST', url: '/api/v1/admin/posts', headers: h, payload: {
      title: 'Sanitize Me Please', category: 'Tactical Analysis', status: 'draft', bodyHtml: html,
      metrics: [{ label: 'PPDA', value: '7.4', tone: 'primary' }] } });
    expect(created.statusCode).toBe(201);
    const { id, slug } = created.json().post;

    // draft is invisible publicly
    expect((await app.inject({ method: 'GET', url: `/api/v1/posts/${slug}` })).statusCode).toBe(404);

    const full = (await app.inject({ method: 'GET', url: `/api/v1/admin/posts/${id}`, headers: h })).json().post;
    expect(full.bodyHtml).not.toMatch(/<script|onerror|javascript:|<iframe/i);
    expect(full.bodyHtml).toContain('<strong>bold</strong>');
    expect(full.bodyHtml).toContain('href="https://ok.example/x"');
    expect(full.bodyHtml).toContain('rel="noopener noreferrer nofollow"');
    expect(full.bodyHtml).not.toContain('src="x"');          // relative/unknown image dropped
    expect(full.bodyHtml).toContain('https://cdn.example/a.png');

    const pub = await app.inject({ method: 'PUT', url: `/api/v1/admin/posts/${id}`, headers: h, payload: {
      title: 'Sanitize Me Please', category: 'Tactical Analysis', status: 'published', bodyHtml: html } });
    expect(pub.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/api/v1/posts/${slug}` })).statusCode).toBe(200);

    const reader = await register(app);
    for (let i = 0; i < 3; i++) await app.inject({ method: 'POST', url: `/api/v1/posts/${slug}/read`, headers: bearer(reader.accessToken) });
    const list = (await app.inject({ method: 'GET', url: '/api/v1/admin/posts', headers: h })).json().items;
    expect(list.find((p: any) => p.id === id).reads).toBe(1);
    // The public article carries the date it was last edited, for the sitemap.
    expect((await app.inject({ method: 'GET', url: `/api/v1/posts/${slug}` })).json().post.updatedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it('marks a sponsored post: the sponsor is public, its outside links say rel=sponsored, and clearing the name undoes it', async () => {
    const admin = await registerAdmin(app);
    const h = bearer(admin.accessToken);
    const payload = { title: 'A Paid Placement', category: 'Match Preview', status: 'published', bodyHtml: '<p>See <a href="https://ok.example/x">them</a> or <a href="/history">our record</a>.</p>' };
    const created = await app.inject({ method: 'POST', url: '/api/v1/admin/posts', headers: h, payload: { ...payload, sponsor: '  Example Bookmaker  ' } });
    expect(created.statusCode).toBe(201);
    const { id, slug } = created.json().post;
    expect(created.json().post.sponsor).toBe('Example Bookmaker');

    const pub = (await app.inject({ method: 'GET', url: `/api/v1/posts/${slug}` })).json().post;
    expect(pub.sponsor).toBe('Example Bookmaker');
    expect(pub.bodyHtml).toContain('rel="sponsored noopener noreferrer nofollow"');
    expect(pub.bodyHtml).toContain('<a href="/history">');        // a link to this site is untouched
    const listed = (await app.inject({ method: 'GET', url: '/api/v1/posts?limit=50' })).json().items.find((p: any) => p.slug === slug);
    expect(listed.sponsor).toBe('Example Bookmaker');

    // An ordinary post has no sponsor and keeps its plain rel.
    const plain = await app.inject({ method: 'POST', url: '/api/v1/admin/posts', headers: h, payload: { ...payload, title: 'An Ordinary Post' } });
    const plainPub = (await app.inject({ method: 'GET', url: `/api/v1/posts/${plain.json().post.slug}` })).json().post;
    expect(plainPub.sponsor).toBeNull();
    expect(plainPub.bodyHtml).not.toContain('sponsored');

    // Editing the post with an empty sponsor removes the label (the stored text itself never held it).
    const cleared = await app.inject({ method: 'PUT', url: `/api/v1/admin/posts/${id}`, headers: h, payload: { ...payload, sponsor: '   ' } });
    expect(cleared.statusCode).toBe(200);
    const after = (await app.inject({ method: 'GET', url: `/api/v1/posts/${slug}` })).json().post;
    expect(after.sponsor).toBeNull();
    expect(after.bodyHtml).not.toContain('sponsored');
  });

  it('rejects publishing an empty post and bad cover URLs', async () => {
    const admin = await registerAdmin(app);
    const h = bearer(admin.accessToken);
    const empty = await app.inject({ method: 'POST', url: '/api/v1/admin/posts', headers: h, payload: {
      title: 'Empty one', category: 'Match Preview', status: 'published', bodyHtml: '<p> </p>' } });
    expect(empty.statusCode).toBe(400);
    const cover = await app.inject({ method: 'POST', url: '/api/v1/admin/posts', headers: h, payload: {
      title: 'Bad cover', category: 'Match Preview', status: 'draft', bodyHtml: '<p>x</p>', coverUrl: 'javascript:alert(1)' } });
    expect(cover.statusCode).toBe(400);
  });

  it('accepts real images and rejects disguised files on upload', async () => {
    const admin = await registerAdmin(app);
    const h = bearer(admin.accessToken);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
    const ok = multipart('cover.png', 'image/png', png);
    const good = await app.inject({ method: 'POST', url: '/api/v1/admin/media', payload: ok.body, headers: { ...h, ...ok.headers } });
    expect(good.statusCode).toBe(201);
    expect(good.json().url).toMatch(/\/uploads\/[0-9a-f]{32}\.png$/);
    const served = await app.inject({ method: 'GET', url: new URL(good.json().url, 'http://test.local').pathname });
    expect(served.statusCode).toBe(200);

    const fake = multipart('evil.png', 'image/png', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'.padEnd(64)));
    const bad = await app.inject({ method: 'POST', url: '/api/v1/admin/media', payload: fake.body, headers: { ...h, ...fake.headers } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('BAD_IMAGE');
  });
});

describe('account', () => {
  it('updates settings and deletes the account only with the right password', async () => {
    const u = await register(app);
    const h = bearer(u.accessToken);
    const patch = await app.inject({ method: 'PATCH', url: '/api/v1/me', headers: h, payload: { name: 'New Name', notificationsEnabled: false } });
    expect(patch.json().user).toMatchObject({ name: 'New Name', notificationsEnabled: false });
    const wrong = await app.inject({ method: 'DELETE', url: '/api/v1/me', headers: h, payload: { password: 'nope-nope' } });
    expect(wrong.statusCode).toBe(401);
    const del = await app.inject({ method: 'DELETE', url: '/api/v1/me', headers: h, payload: { password: u.password } });
    expect(del.statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/api/v1/me', headers: h })).statusCode).toBe(401);
  });
});
