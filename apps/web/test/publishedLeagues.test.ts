import { afterAll, describe, expect, it } from 'vitest';
import { pool } from './helpers';
import { hasEnoughHistory, isPublishedLeague, MIN_LEAGUE_HISTORY, PUBLISHED_LEAGUE_IDS, RETIRED_LEAGUES } from '../src/server/lib/publishedLeagues';
import { pruneOldData } from '../src/server/services/maintenance';
import { emptySummary, upsertFixtures } from '../src/server/services/footballSync';

const count = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0].n as number;

describe('published competitions', () => {
   

  it('lists top flights, big second tiers, cups and internationals, and leaves lower divisions out', () => {
    for (const id of [39, 40, 140, 307, 2, 848, 1, 45]) expect(isPublishedLeague(id), String(id)).toBe(true);
    // Saudi Division 1 / 2, Spanish Tercera RFEF, German Oberliga, Italian Serie D, youth and women's leagues
    for (const id of [308, 309, 439, 749, 426, 1240, 1227, 44, 667, 14]) expect(isPublishedLeague(id), String(id)).toBe(false);
    expect(isPublishedLeague(null)).toBe(false);
    expect(new Set(PUBLISHED_LEAGUE_IDS).size).toBe(PUBLISHED_LEAGUE_IDS.length); // no duplicate ids
  });

  it('asks domestic leagues for a minimum of history, but not cups', () => {
    expect(hasEnoughHistory(307, MIN_LEAGUE_HISTORY - 1)).toBe(false);
    expect(hasEnoughHistory(307, MIN_LEAGUE_HISTORY)).toBe(true);
    expect(hasEnoughHistory(2, 0)).toBe(true);
  });

  const fixture = (id: number, leagueId: number) => ({
    fixture: { id, date: new Date(Date.now() + 36e5).toISOString(), status: { short: 'NS', elapsed: null, extra: null } },
    league: { id: leagueId, name: `Test comp ${leagueId}`, country: 'Testland', season: 2026 },
    teams: { home: { id: id * 10 + 1, name: `Home FC ${id}` }, away: { id: id * 10 + 2, name: `Away FC ${id}` } },
    goals: { home: null, away: null },
  });

  it('does not store fixtures of an unpublished competition, but stores a published one', async () => {
    await upsertFixtures([fixture(8800001, 308)], emptySummary());
    await upsertFixtures([fixture(8800002, 22)], emptySummary());
    expect(await count(`SELECT count(*)::int n FROM matches WHERE ext_id = 8800001`)).toBe(0);
    expect(await count(`SELECT count(*)::int n FROM leagues WHERE ext_id = 308`)).toBe(0);
    expect(await count(`SELECT count(*)::int n FROM matches WHERE ext_id = 8800002`)).toBe(1);
  });

  it('clears unsettled matches of dropped competitions in the nightly clean-up but keeps settled tips', async () => {
    const lg = (await pool.query(`INSERT INTO leagues (slug, name, sport, ext_id) VALUES ('dropped-lg-test', 'Dropped test league', 'football', 998001) RETURNING id`)).rows[0].id;
    const team = async (n: string, ext: number) => (await pool.query(`INSERT INTO teams (name, sport, league_id, ext_id) VALUES ($1,'football',$2,$3) RETURNING id`, [n, lg, ext])).rows[0].id;
    const h = await team('Drop Home', 998101), a = await team('Drop Away', 998102);
    const mk = async (status: string, outcome: string) => {
      const id = (await pool.query(
        `INSERT INTO matches (sport, league_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, tip_outcome)
         VALUES ('football',$1,$2,$3, now() - interval '2 days', $4, 1, 0, $5) RETURNING id`, [lg, h, a, status, outcome])).rows[0].id as string;
      await pool.query(`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1,'home_win',70,true)`, [id]);
      return id;
    };
    const upcoming = await mk('upcoming', 'pending'), unsettled = await mk('ended', 'pending'), won = await mk('ended', 'won'), lost = await mk('ended', 'lost');
    await pruneOldData();
    const left = (await pool.query(`SELECT id FROM matches WHERE id = ANY($1::uuid[])`, [[upcoming, unsettled, won, lost]])).rows.map((r) => r.id);
    expect(left.sort()).toEqual([won, lost].sort());
    expect(await count(`SELECT count(*)::int n FROM match_predictions WHERE match_id = $1`, [upcoming])).toBe(0); // cascaded
  });

  it('has taken off the small leagues whose tips kept missing, and kept the ones that were doing well', () => {
    expect(RETIRED_LEAGUES.map(([id]) => id).sort((a, b) => a - b)).toEqual([200, 210, 296, 301, 318, 332, 333]);
    for (const [id, name] of RETIRED_LEAGUES) expect(isPublishedLeague(id), name).toBe(false);
    // other small leagues that won more often than they claimed are still published
    for (const id of [233, 399, 290, 288, 186, 202, 203, 197, 274, 340]) expect(isPublishedLeague(id), String(id)).toBe(true);
  });
});
