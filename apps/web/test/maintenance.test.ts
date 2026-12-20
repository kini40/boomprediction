import { afterAll, describe, expect, it } from 'vitest';
import { pool } from './helpers';
import { pruneOldData, RETENTION } from '../src/server/services/maintenance';
import { makeMatch } from './helpers';

const count = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0].n as number;
const ago = (days: number) => `now() - interval '${days} days'`;

/** An ended match with a published tip, an extra market row and bookmaker odds, kicked off `days` ago. */
async function endedMatch(days: number) {
  const id = await makeMatch({ status: 'ended', home: 2, away: 1 });
  await pool.query(`UPDATE matches SET kickoff_at = ${ago(days)} WHERE id = $1`, [id]);
  await pool.query(`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1,'over_1_5',80,false)`, [id]);
  await pool.query(`INSERT INTO match_odds (match_id, market, odds, bookmaker, implied, books) VALUES ($1,'home_win',1.9,'Book',50,3)`, [id]);
  return id;
}
const rows = (t: string, id: string) => count(`SELECT count(*)::int n FROM ${t} WHERE match_id = $1`, [id]);

describe('retention', () => {
   

  it('drops extra market rows after 30 days but keeps the published tip', async () => {
    const recent = await endedMatch(RETENTION.otherMarketsDays - 5), old = await endedMatch(RETENTION.otherMarketsDays + 5);
    await pruneOldData();
    expect(await rows('match_predictions', recent)).toBe(2);
    expect(await rows('match_predictions', old)).toBe(1);
    expect(await count(`SELECT count(*)::int n FROM match_predictions WHERE match_id = $1 AND is_selected`, [old])).toBe(1);
  });

  it('drops odds after 90 days and whole matches after two years, never touching a match that a post links to', async () => {
    const mid = await endedMatch(RETENTION.matchDetailDays + 10), ancient = await endedMatch(RETENTION.matchDays + 10), linked = await endedMatch(RETENTION.matchDays + 10);
    const post = (await pool.query(`INSERT INTO posts (slug, title, category, status, author_name) VALUES ('p-' || gen_random_uuid(), 't', 'news', 'published', 'T') RETURNING id`)).rows[0].id;
    await pool.query(`INSERT INTO post_matches (post_id, match_id) VALUES ($1,$2)`, [post, linked]);
    await pruneOldData();
    expect(await rows('match_odds', mid)).toBe(0);
    expect(await count(`SELECT count(*)::int n FROM matches WHERE id = $1`, [mid])).toBe(1);
    expect(await count(`SELECT count(*)::int n FROM matches WHERE id = $1`, [ancient])).toBe(0);
    expect(await rows('match_predictions', ancient)).toBe(0); // cascaded
    expect(await count(`SELECT count(*)::int n FROM matches WHERE id = $1`, [linked])).toBe(1);
  });

  it('never removes upcoming or live matches, however old their kickoff looks', async () => {
    const live = await makeMatch({ status: 'live' }), up = await makeMatch({ status: 'upcoming' });
    await pool.query(`UPDATE matches SET kickoff_at = ${ago(RETENTION.matchDays + 50)} WHERE id = ANY($1::uuid[])`, [[live, up]]);
    await pruneOldData();
    expect(await count(`SELECT count(*)::int n FROM matches WHERE id = ANY($1::uuid[])`, [[live, up]])).toBe(2);
  });

  it('trims training results by age and removes impossible future-dated ones', async () => {
    const ins = (ext: number, when: string) => pool.query(
      `INSERT INTO training_results (fixture_ext, league_ext, played_at, home_ext, away_ext, hg, ag) VALUES ($1, 9, ${when}, 1, 2, 1, 0)`, [ext]);
    await ins(910001, ago(RETENTION.trainingResultDays + 5)); await ins(910002, ago(RETENTION.trainingResultDays - 5));
    await ins(910003, `now() + interval '200 days'`);
    await pruneOldData();
    const left = (await pool.query(`SELECT fixture_ext FROM training_results WHERE fixture_ext BETWEEN 910001 AND 910003`)).rows.map((r) => r.fixture_ext);
    expect(left).toEqual([910002]);
  });

  it('keeps past results that a live marker points at and drops the rest', async () => {
    const res = (ext: number, home: number, away: number) => pool.query(
      `INSERT INTO past_results (fixture_ext, played_at, league_name, home_ext, home_name, away_ext, away_name, hg, ag) VALUES ($1, ${ago(40)}, 'L', $2, 'H', $3, 'A', 1, 1)`, [ext, home, away]);
    await res(920001, 7001, 7002);  // team 7001 is tracked
    await res(920002, 7003, 7004);  // pair 7003-7004 is tracked
    await res(920003, 7005, 7006);  // nothing tracks it
    await pool.query(`INSERT INTO insights_sync (key, synced_at) VALUES ('team:7001', now()), ('h2h:7003-7004', now()), ('team:7777', ${ago(RETENTION.insightsDays + 5)})`);
    await pruneOldData();
    const left = (await pool.query(`SELECT fixture_ext FROM past_results WHERE fixture_ext BETWEEN 920001 AND 920003 ORDER BY 1`)).rows.map((r) => r.fixture_ext);
    expect(left).toEqual([920001, 920002]);
    expect(await count(`SELECT count(*)::int n FROM insights_sync WHERE key = 'team:7777'`)).toBe(0); // stale marker
    expect(await count(`SELECT count(*)::int n FROM insights_sync WHERE key = 'team:7001'`)).toBe(1);
  });

  it('removes long-expired sign-in tokens and codes, keeps live ones', async () => {
    const user = (await pool.query(`INSERT INTO users (name, email, password_hash) VALUES ('T', 'ret-' || gen_random_uuid() || '@t.dev', 'x') RETURNING id`)).rows[0].id;
    await pool.query(`INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1,'old-' || gen_random_uuid(), ${ago(RETENTION.authDays + 3)}), ($1,'new-' || gen_random_uuid(), now() + interval '20 days')`, [user]);
    await pool.query(`INSERT INTO otp_codes (email, code_hash, expires_at) VALUES ('a@t.dev','h', ${ago(RETENTION.authDays + 3)}), ('b@t.dev','h', now() + interval '5 minutes')`);
    await pruneOldData();
    expect(await count(`SELECT count(*)::int n FROM refresh_tokens WHERE user_id = $1`, [user])).toBe(1);
    expect(await count(`SELECT count(*)::int n FROM otp_codes WHERE email IN ('a@t.dev','b@t.dev')`)).toBe(1);
  });

  it('a dry run reports the rows but removes nothing', async () => {
    await pool.query(`INSERT INTO training_results (fixture_ext, league_ext, played_at, home_ext, away_ext, hg, ag) VALUES (930001, 9, now() + interval '300 days', 1, 2, 0, 0)`);
    const r = await pruneOldData(true);
    expect(r.dryRun).toBe(true);
    expect(r.rules.find((x) => x.table === 'training_results')!.rows).toBeGreaterThanOrEqual(1);
    expect(await count(`SELECT count(*)::int n FROM training_results WHERE fixture_ext = 930001`)).toBe(1);
  });
});
