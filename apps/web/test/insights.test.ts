import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool } from './helpers';
import { buildPreview, letterFor, summariseForm, summariseH2h, type PastResult } from '../src/server/lib/insights';
import { staleTeams } from '../src/server/services/insights';
import { makeApp, makeMatch, type App } from './helpers';

const DAY = 86_400_000;
const KICKOFF = Date.UTC(2026, 11, 12, 15, 0);
let id = 0;
/** `a` v `b` finished `hg`-`ag`, `daysAgo` days before kickoff. */
const game = (a: number, b: number, hg: number, ag: number, daysAgo: number): PastResult => ({
  fixtureExt: ++id, playedAt: new Date(KICKOFF - daysAgo * DAY).toISOString(), league: 'League', leagueLogo: null,
  home: { ext: a, name: `T${a}`, logo: null }, away: { ext: b, name: `T${b}`, logo: null }, hg, ag, htHome: null, htAway: null,
});

describe('form maths', () => {
  const rows = [game(1, 2, 2, 0, 4), game(3, 1, 1, 1, 8), game(1, 4, 0, 1, 12), game(5, 1, 0, 3, 16)];

  it('gives the result from the right side', () => {
    expect(rows.map((r) => letterFor(1, r))).toEqual(['W', 'D', 'L', 'W']);
    expect(rows.map((r) => letterFor(2, r))[0]).toBe('L');
  });

  it('counts results, goals, markets, venue splits and rest days', () => {
    const f = summariseForm(1, rows, KICKOFF);
    expect([f.played, f.wins, f.draws, f.losses]).toEqual([4, 2, 1, 1]);
    expect(f.last5).toEqual(['W', 'D', 'L', 'W']);
    expect(f.goalsForAvg).toBe(1.5);       // 2+1+0+3 over 4
    expect(f.goalsAgainstAvg).toBe(0.5);   // 0+1+1+0 over 4
    expect([f.over15, f.over25, f.over35]).toEqual([3, 1, 0]); // totals 2, 2, 1, 3
    expect(f.btts).toBe(1);
    expect(f.cleanSheets).toBe(2);
    expect(f.failedToScore).toBe(1);
    expect(f.home).toMatchObject({ played: 2, wins: 1, losses: 1, goalsFor: 2, goalsAgainst: 1 });
    expect(f.away).toMatchObject({ played: 2, wins: 1, draws: 1, goalsFor: 4, goalsAgainst: 1 });
    expect(f.restDays).toBe(4);
  });

  it('copes with no games', () => {
    const f = summariseForm(1, [], KICKOFF);
    expect(f).toMatchObject({ played: 0, goalsForAvg: null, restDays: null });
  });
});

describe('head-to-head maths', () => {
  it('judges every meeting from the home side of the fixture, whichever ground it was played on', () => {
    const rows = [game(1, 2, 2, 1, 100), game(2, 1, 0, 0, 200), game(2, 1, 3, 1, 300), game(1, 2, 1, 1, 400)];
    const h = summariseH2h(1, rows);
    expect([h.meetings, h.homeWins, h.draws, h.awayWins]).toEqual([4, 1, 2, 1]);
    expect(h.goalsPerMatch).toBe(2.3); // 3+0+4+2 = 9 over 4
    expect(h.bttsPct).toBe(75);
    expect(h.over15Pct).toBe(75);
    expect(h.over25Pct).toBe(50);
  });
});

describe('preview', () => {
  const rows = [game(1, 2, 2, 0, 4), game(3, 1, 1, 1, 8), game(1, 4, 0, 1, 12), game(5, 1, 0, 3, 16)];
  const form = summariseForm(1, rows, KICKOFF);

  it('only states what the numbers support and flags a tip far from the bookmakers', () => {
    const text = buildPreview({
      league: 'L', home: { name: 'Alpha', form }, away: { name: 'Beta', form: summariseForm(2, [], KICKOFF) },
      h2h: summariseH2h(1, [game(1, 2, 2, 1, 100)]),
      tip: { label: 'Home Win', confidence: 70, odds: { price: 2, bookmaker: 'Bet365', implied: 45, edge: 25 } },
    })!;
    expect(text).toContain('Alpha have 2 wins, 1 draw and 1 defeat from their last 4');
    expect(text).not.toContain('Beta have');            // no games, no sentence
    expect(text).not.toContain('meetings');             // one meeting is not a pattern
    expect(text).toContain('Home Win at 70% confidence');
    expect(text).toContain('2.00 (Bet365)');
    expect(text).toContain('treat this tip with caution');
  });

  it('is null when there is nothing to say', () => {
    const empty = summariseForm(1, [], KICKOFF);
    expect(buildPreview({ league: 'L', home: { name: 'A', form: empty }, away: { name: 'B', form: empty }, h2h: summariseH2h(1, []), tip: null })).toBeNull();
  });
});

describe('when a team needs downloading again', () => {
  const HOUR = 3_600_000;
  /** A fresh match whose home team has a unique provider id; returns that id. */
  async function teamWithMatch(status: string, kickoffHoursAgo: number): Promise<number> {
    const mid = await makeMatch({ status, home: status === 'ended' ? 1 : null, away: status === 'ended' ? 0 : null });
    const ext = 7_000_000 + Math.floor(Math.random() * 900_000);
    await pool.query(`UPDATE teams SET ext_id = $2 WHERE id = (SELECT home_team_id FROM matches WHERE id = $1)`, [mid, ext]);
    await pool.query(`UPDATE matches SET kickoff_at = now() - ($2 || ' hours')::interval WHERE id = $1`, [mid, String(kickoffHoursAgo)]);
    return ext;
  }
  const syncedAgo = (ext: number, hours: number) => pool.query(
    `INSERT INTO insights_sync (key, synced_at) VALUES ($1, now() - ($2 || ' hours')::interval)`, [`team:${ext}`, String(hours)]);

  it('downloads a team never seen, skips one that has not played since, and refreshes one that has or is over 3 days old', async () => {
    const never = await teamWithMatch('upcoming', -5);
    expect(await staleTeams([never])).toEqual([never]);

    const quiet = await teamWithMatch('upcoming', -5);     // next game still ahead
    await syncedAgo(quiet, 30);
    expect(await staleTeams([quiet])).toEqual([]);

    const played = await teamWithMatch('ended', 20);       // ended 20h ago, but last downloaded 30h ago
    await syncedAgo(played, 30);
    expect(await staleTeams([played])).toEqual([played]);

    const upToDate = await teamWithMatch('ended', 20);     // ended 20h ago, synced 10h ago: already includes it
    await syncedAgo(upToDate, 10);
    expect(await staleTeams([upToDate])).toEqual([]);

    const old = await teamWithMatch('upcoming', -5);
    await syncedAgo(old, 80);
    expect(await staleTeams([old])).toEqual([old]);
    expect(await staleTeams([])).toEqual([]);
  });
});

describe('GET /matches/:id/insights', () => {
  let app: App;
  beforeAll(async () => { app = await makeApp(); });
  afterAll(async () => { await app.close(); });

  it('returns form, meetings and recent games from before kickoff only, and says so when there is no data', async () => {
    const mid = await makeMatch({ status: 'upcoming', market: 'home_win', confidence: 61 });
    const base = 9_000_000 + Math.floor(Math.random() * 900_000);
    const [homeExt, awayExt] = [base, base + 1];
    await pool.query(`UPDATE teams SET ext_id = CASE id WHEN (SELECT home_team_id FROM matches WHERE id=$1) THEN $2::int ELSE $3::int END
                       WHERE id IN (SELECT home_team_id FROM matches WHERE id=$1 UNION SELECT away_team_id FROM matches WHERE id=$1)`, [mid, homeExt, awayExt]);
    const k = (await pool.query('SELECT kickoff_at FROM matches WHERE id = $1', [mid])).rows[0].kickoff_at as Date;

    // no stored games yet -> not available
    expect((await app.inject({ method: 'GET', url: `/api/v1/matches/${mid}/insights` })).json().available).toBe(false);

    const ins = (fx: number, h: number, a: number, hg: number, ag: number, days: number) => pool.query(
      `INSERT INTO past_results (fixture_ext, played_at, league_name, home_ext, home_name, away_ext, away_name, hg, ag)
       VALUES ($1, $2, 'Test League', $3, 'H', $4, 'A', $5, $6)`, [fx, new Date(k.getTime() - days * DAY), h, a, hg, ag]);
    const other = base + 50;
    await ins(base * 10 + 1, homeExt, other, 2, 0, 3);
    await ins(base * 10 + 2, other, homeExt, 1, 1, 9);
    await ins(base * 10 + 3, awayExt, other, 0, 4, 5);
    await ins(base * 10 + 4, homeExt, awayExt, 1, 0, 400);     // an earlier meeting
    await ins(base * 10 + 5, homeExt, other, 9, 9, -2);        // played AFTER kickoff: must not count

    // Only the meeting is stored so far: a team whose own games were never downloaded must not borrow the meeting as its form.
    const partial = (await app.inject({ method: 'GET', url: `/api/v1/matches/${mid}/insights` })).json();
    expect(partial.home).toMatchObject({ complete: false, recent: [] });
    expect(partial.home.form.played).toBe(0);

    await pool.query(`INSERT INTO insights_sync (key) VALUES ($1), ($2)`, [`team:${homeExt}`, `team:${awayExt}`]);
    const body = (await app.inject({ method: 'GET', url: `/api/v1/matches/${mid}/insights` })).json();
    expect(body.available).toBe(true);
    expect(body.home.complete).toBe(true);
    expect(body.home.form).toMatchObject({ played: 3, wins: 2, draws: 1, losses: 0, restDays: 3 }) // incl. the old meeting;
    expect(body.home.recent.map((r: any) => r.result)).toEqual(['W', 'D', 'W']);
    expect(body.home.recent.every((r: any) => new Date(r.playedAt) < k)).toBe(true);
    expect(body.away.form.played).toBe(2);
    expect(body.h2h.summary).toMatchObject({ meetings: 1, homeWins: 1, draws: 0, awayWins: 0 });
    expect(body.preview).toContain('Home Win at 61% confidence');
    expect((await app.inject({ method: 'GET', url: `/api/v1/matches/00000000-0000-4000-8000-000000000000/insights` })).statusCode).toBe(404);
  });
});
