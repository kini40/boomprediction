import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { env, setEnv } from '../src/server/env';
import { analysePending, emptySummary, fullSync, liveTick, retrainModel, scoreTick, settleCornerTips, tableDue, upsertFixtures } from '../src/server/services/footballSync';
import { syncTraining, trainCalibration } from '../src/server/services/modelTraining';
import { pacing } from '../src/server/lib/footballApi';
import { fetchOdds } from '../src/server/services/odds';
import { backfillTrainingHalfCorners } from '../src/server/services/corners';
import { runJob, runScheduled, type Step } from '../src/server/services/scheduler';
import { pool } from './helpers';

/** The whole sync against a made-up football provider: every write the background jobs make runs on a real database. */
const HOUR = 3_600_000, DAY = 24 * HOUR;
const team = (id: number) => ({ id, name: `Club ${id}`, logo: `https://img.test/${id}.png` });
const league = { id: 39, name: 'Premier League', country: 'England', season: 2026, logo: 'https://img.test/l.png' };
const fx = (id: number, home: number, away: number, offset: number, short: string, goals: [number, number] | null = null) => ({
  fixture: { id, date: new Date(Date.now() + offset).toISOString(), status: { short, elapsed: short === '1H' ? 20 : null, extra: null },
    venue: id === 9001 ? { id: 556, name: 'Old Test Ground', city: 'Teston' } : { id: null, name: null, city: null } },
  league, teams: { home: team(home), away: team(away) },
  goals: { home: goals?.[0] ?? null, away: goals?.[1] ?? null },
  score: {
    fulltime: { home: goals?.[0] ?? null, away: goals?.[1] ?? null },
    // About half of the goals come before the break: an odd goal falls in the first half for every other fixture.
    halftime: { home: goals ? Math.floor(goals[0] / 2) + (goals[0] % 2 && id % 2 ? 1 : 0) : null, away: goals ? Math.floor(goals[1] / 2) + (goals[1] % 2 && id % 2 ? 1 : 0) : null },
  },
});

/** A season and a half of results between 16 clubs, stronger clubs scoring more. */
const history = Array.from({ length: 2200 }, (_, i) => {
  const home = 1 + (i % 16), away = 1 + ((i + 1 + (i % 15)) % 16);
  const goals = (team: number, k: number) => (i * k + team) % (2 + Math.floor((17 - team) / 4));
  return fx(500_000 + i, home, away === home ? (home % 16) + 1 : away, -(2 + (i % 500)) * DAY, 'FT', [goals(home, 7), goals(away, 5)]);
});

const upcoming = [fx(9001, 1, 2, 5 * HOUR, 'NS'), fx(9002, 3, 4, 26 * HOUR, 'NS'), fx(9003, 5, 6, 40 * 60_000, 'NS')];
let fixtures = [...upcoming, fx(9004, 7, 8, -5 * HOUR, 'FT', [2, 1])];
const calls: string[] = [];
/** What the provider adds to a fixture that is asked for by id. */
const detail = {
  events: [{ type: 'Goal', detail: 'Normal Goal', team: { id: 7 }, player: { name: 'Scorer' }, time: { elapsed: 12, extra: null } }],
  statistics: [7, 8].map((id) => ({ team: { id }, statistics: [
    { type: 'Ball Possession', value: '50%' }, { type: 'Total Shots', value: 9 }, { type: 'Corner Kicks', value: id === 7 ? 6 : 4 }] })),
  lineups: [{ team: { id: 5 }, formation: '4-4-2', startXI: [{ player: { id: 1, name: 'Keeper', number: 1, pos: 'G' } }] }],
};
let tablesDown = false;
const askedById = (id: number) => calls.filter((c) => c.startsWith('/fixtures?ids=') && decodeURIComponent(c).split(/[=&-]/).includes(String(id)));

function answer(url: URL): unknown[] {
  const q = url.searchParams;
  switch (url.pathname) {
    case '/standings':
      return q.get('league') !== '39' ? [] : [{ league: { standings: [Array.from({ length: 4 }, (_, i) => ({
        team: team(i + 1), points: 30 - i, all: { played: 10, win: 8 - i, draw: 1, lose: 1 + i, goals: { for: 20, against: 8 } } }))] } }];
    case '/players/topscorers':
      return q.get('league') !== '39' ? [] : [{ player: { id: 77, name: 'Ada Striker' }, statistics: [{ team: team(1), goals: { total: 9, assists: 3 } }] }];
    case '/fixtures': {
      if (q.get('status')) return q.get('league') === '39' && q.get('season') === '2026' ? history : [];
      if (q.get('live')) return fixtures.filter((f) => f.fixture.status.short === '1H');
      if (q.get('ids')) {
        const asked = q.get('ids')!.split('-');
        // Old results come with corners too, from a fixed pattern: 7 to 14 in a match.
        const corners = (f: typeof history[number]) => [f.teams.home.id, f.teams.away.id].map((id, i) => ({
          team: { id }, statistics: [{ type: 'Corner Kicks', value: i === 0 ? 4 + (f.fixture.id % 5) : 3 + (f.fixture.id % 4) }] }));
        return [
          ...fixtures.filter((f) => asked.includes(String(f.fixture.id))).map((f) => ({ ...f, ...detail })),
          ...history.filter((f) => asked.includes(String(f.fixture.id))).map((f) => ({ ...f, statistics: corners(f) })),
        ];
      }
      if (q.get('team')) return history.filter((f) => [f.teams.home.id, f.teams.away.id].includes(Number(q.get('team')))).slice(0, 10);
      if (q.get('date')) return fixtures.filter((f) => f.fixture.date.startsWith(q.get('date')!));
      return q.get('league') === '39' ? upcoming : [];
    }
    case '/fixtures/statistics': {
      // One match's statistics by half: about 45% of each side's corners come before the break.
      const id = Number(q.get('fixture'));
      const f = [...history, ...fixtures].find((x) => x.fixture.id === id);
      if (!f || q.get('half') !== 'true') return [];
      const [home, away] = id === 9004 ? [6, 4] : [4 + (id % 5), 3 + (id % 4)];
      return [[f.teams.home.id, home], [f.teams.away.id, away]].map(([team, full]) => ({
        team: { id: team },
        statistics_1h: [{ type: 'Corner Kicks', value: Math.round(full * 0.45) }],
        statistics_2h: [{ type: 'Corner Kicks', value: full - Math.round(full * 0.45) }],
      }));
    }
    case '/fixtures/headtohead': return history.slice(0, 3);
    case '/odds': {
      // Like the provider: every bet type unless one is asked for.
      if (q.get('page') !== '1') return [];
      const bets = [
        { id: 1, values: [{ value: 'Home', odd: '1.90' }, { value: 'Draw', odd: '3.40' }, { value: 'Away', odd: '4.20' }] },
        { id: 45, values: [{ value: 'Over 9.5', odd: '1.95' }, { value: 'Under 9.5', odd: '1.85' }] },
        { id: 999, values: [{ value: 'Anything', odd: '2.00' }] },   // a bet type we do not price
      ].filter((b) => !q.get('bet') || String(b.id) === q.get('bet'));
      return bets.length ? [{ fixture: { id: 9001 }, bookmakers: [{ id: 1, name: 'Book', bets }] }] : [];
    }
    default: return [];
  }
}

beforeAll(() => {
  setEnv({ ...env(), API_FOOTBALL_KEY: 'test-key' });
  pacing.gapMs = 0; // the provider is faked: no need to space the requests out
  vi.stubGlobal('fetch', async (input: URL) => {
    const url = new URL(input);
    calls.push(url.pathname + url.search);
    if (tablesDown && url.pathname === '/standings') return Response.json({ response: [], errors: { server: 'down' } });
    return Response.json({ response: answer(url), errors: [], paging: { total: 1 } }, { headers: { 'x-ratelimit-requests-remaining': '7000' } });
  });
});
afterAll(() => { vi.unstubAllGlobals(); });

const count = async (query: string) => (await pool.query(query)).rows[0].n as number;

describe('background jobs', () => {
  it('full sync stores competitions, tables, matches, history and predictions', async () => {
    const sum = await fullSync();
    expect(sum.errors).toEqual([]);
    expect(await count('SELECT count(*) AS n FROM standings')).toBe(4);
    expect(await count('SELECT count(*) AS n FROM scorers')).toBe(1);
    expect(await count('SELECT count(*) AS n FROM matches')).toBe(4);
    expect(sum.trainingResults).toBe(2200);
    expect(sum.analysed).toBe(4);
    expect(await count('SELECT count(*) AS n FROM match_predictions WHERE is_selected = 1')).toBe(4);
    expect(await count(`SELECT count(*) AS n FROM matches WHERE analysis_status = 'picked' AND pick_score IS NOT NULL`)).toBe(4);
    // The markets added later (a side's goals, goals in the first half) were calibrated by the training that ran just before,
    // so every match carries all nineteen. Half-time scores are kept with the matches and with the downloaded results.
    // Corners: the history was asked for in batches of 20 (at most 100 requests a run), the finished match's came with its statistics,
    // and each line was calibrated, so a match has all 24 markets.
    expect(await count(`SELECT count(*) AS n FROM match_predictions WHERE match_id = (SELECT id FROM matches WHERE ext_id = 9001)`)).toBe(24);
    expect(await count(`SELECT count(*) AS n FROM model_calibration WHERE market IN ('home_over_1_5', 'away_over_0_5', 'ht_over_0_5', 'ht_over_1_5')`)).toBe(4);
    expect(await count(`SELECT count(*) AS n FROM model_calibration WHERE market LIKE 'corners_over_%'`)).toBe(5);
    expect(await count('SELECT count(*) AS n FROM training_results WHERE ch IS NOT NULL AND ca IS NOT NULL')).toBe(2000);
    expect(await count('SELECT count(*) AS n FROM training_results WHERE corners_checked = 0')).toBe(200);
    expect(calls.filter((c) => c.startsWith('/fixtures?ids=')).length).toBeGreaterThanOrEqual(100);
    expect(await count(`SELECT count(*) AS n FROM matches WHERE ext_id = 9004 AND corners_home = 6 AND corners_away = 4`)).toBe(1);
    expect(Number((await pool.query(`SELECT value FROM model_params WHERE key = 'corner_disp'`)).rows[0].value)).toBeGreaterThan(4);
    expect(await count(`SELECT count(*) AS n FROM matches WHERE ext_id = 9001 AND json_extract(model_inputs, '$.corners[0]') > 1`)).toBe(1);
    expect(await count('SELECT count(*) AS n FROM training_results WHERE ht_home IS NOT NULL AND ht_away IS NOT NULL')).toBe(2200);
    expect(await count('SELECT count(*) AS n FROM leagues WHERE training_ht_at IS NOT NULL')).toBeGreaterThan(0);
    expect(await count(`SELECT count(*) AS n FROM matches WHERE ext_id = 9004 AND ht_home_score = 1 AND ht_away_score = 0`)).toBe(1);
    const share = (await pool.query(`SELECT value FROM model_params WHERE key = 'ht_share_home'`)).rows[0];
    expect(Number(share.value)).toBeGreaterThan(0.3);
    expect(Number(share.value)).toBeLessThan(0.6);
    // What the model worked from is kept with each tip.
    expect(await count(`SELECT count(*) AS n FROM matches WHERE home_xg > 0 AND away_xg > 0 AND json_extract(model_inputs, '$.source') = 'ratings'`)).toBe(4);
    // The match that had already ended was tipped as a backtest and settled at once.
    expect(await count(`SELECT count(*) AS n FROM matches WHERE ext_id = 9004 AND tip_outcome IN ('won','lost')`)).toBe(1);
    // The ground the provider names is kept with the match; a fixture with no venue stays empty rather than guessed.
    expect((await pool.query('SELECT ext_id, venue_name, venue_city FROM matches WHERE venue_name IS NOT NULL')).rows)
      .toEqual([{ ext_id: 9001, venue_name: 'Old Test Ground', venue_city: 'Teston' }]);
    expect(sum.odds).toBeGreaterThan(0);
    expect(sum.insights).toBeGreaterThan(0);
    expect(await count('SELECT count(*) AS n FROM match_lineups')).toBeGreaterThan(0);
    expect(await count('SELECT count(*) AS n FROM match_events')).toBeGreaterThan(0);
    expect(await count('SELECT count(*) AS n FROM match_stats')).toBeGreaterThan(0);
    // Detail comes with the fixtures themselves, many to a request, never one request per match and kind.
    // (First-half corners are the exception: the provider only has them one match at a time.)
    expect(calls.filter((c) => /^\/fixtures\/(events|lineups)/.test(c) || (/^\/fixtures\/statistics/.test(c) && !c.includes('half=true')))).toEqual([]);
    expect(await count('SELECT count(*) AS n FROM training_results WHERE ch1 IS NOT NULL AND ca1 IS NOT NULL')).toBe(250); // one night's share
    expect(await count('SELECT count(*) AS n FROM training_results WHERE corners_ht_checked = 1')).toBe(250);
    // ...too few to calibrate the 1st-half corner lines yet, so no match carries them.
    expect(await count(`SELECT count(*) AS n FROM match_predictions WHERE market LIKE 'ht_corners%'`)).toBe(0);
  }, 240_000);

  it('running it again changes nothing it should not', async () => {
    const before = (await pool.query('SELECT id, ext_id, pick_score, tip_outcome FROM matches ORDER BY ext_id')).rows;
    calls.length = 0;
    const sum = await fullSync();
    expect(sum.errors).toEqual([]);
    expect(calls.filter((c) => c.startsWith('/odds'))).toEqual([]); // odds were downloaded moments ago
    expect((await pool.query('SELECT id, ext_id, pick_score, tip_outcome FROM matches ORDER BY ext_id')).rows).toEqual(before);
    expect(await count('SELECT count(*) AS n FROM teams')).toBeLessThanOrEqual(16);
  }, 240_000);

  it('downloads half-time scores again for results stored without them', async () => {
    await pool.query('UPDATE training_results SET ht_home = NULL, ht_away = NULL');
    await pool.query('UPDATE leagues SET training_ht_at = NULL');
    calls.length = 0;
    const errors: string[] = [];
    // The league was refreshed moments ago, so only the missing half-time scores can make it download again.
    const tr = await syncTraining(errors, 400, 2);
    expect(errors).toEqual([]);
    expect(tr.leagues).toBe(1);
    expect(calls.filter((c) => c.startsWith('/fixtures?') && c.includes('status=')).length).toBe(2); // this season and the one before
    expect(await count('SELECT count(*) AS n FROM training_results WHERE ht_home IS NOT NULL')).toBe(2200);
    expect(await count('SELECT count(*) AS n FROM training_results')).toBe(2200);                    // filled in, not duplicated
    // Done once: the next run has nothing to fetch.
    calls.length = 0;
    expect((await syncTraining(errors, 400, 2)).leagues).toBe(0);
    expect(calls.filter((c) => c.startsWith('/fixtures?'))).toEqual([]);
  }, 120_000);

  it('settles a 1st-half tip from the half-time score, and leaves it open when the provider gave none', async () => {
    const id = (await pool.query('SELECT id FROM matches WHERE ext_id = 9004')).rows[0].id;
    const ended = (ht: [number, number] | null) => ({
      ...fx(9004, 7, 8, -5 * HOUR, 'FT', [2, 1]),
      score: { fulltime: { home: 2, away: 1 }, halftime: { home: ht?.[0] ?? null, away: ht?.[1] ?? null } },
    });
    const outcome = async () => (await pool.query('SELECT tip_outcome FROM matches WHERE id = $1', [id])).rows[0].tip_outcome;
    const tipOn = async (market: string) => {
      await pool.query('DELETE FROM match_predictions WHERE match_id = $1', [id]);
      await pool.query(`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1, $2, 80, true)`, [id, market]);
      await pool.query(`UPDATE matches SET tip_outcome = 'pending', ht_home_score = NULL, ht_away_score = NULL WHERE id = $1`, [id]);
    };
    await tipOn('ht_over_1_5');
    await upsertFixtures([ended([1, 1])], emptySummary());
    expect(await outcome()).toBe('won');
    await tipOn('ht_over_1_5');
    await upsertFixtures([ended([1, 0])], emptySummary());
    expect(await outcome()).toBe('lost');
    await tipOn('ht_over_0_5');
    await upsertFixtures([ended(null)], emptySummary());
    expect(await outcome()).toBe('pending'); // no half-time score: the tip cannot be judged
    // A tip on a side's goals needs only the final score (2-1: the home side scored twice).
    await tipOn('home_over_1_5');
    await upsertFixtures([ended(null)], emptySummary());
    expect(await outcome()).toBe('won');
    await tipOn('away_over_1_5');
    await upsertFixtures([ended(null)], emptySummary());
    expect(await outcome()).toBe('lost');
  }, 120_000);

  it('learns first-half corners once enough results have them, and publishes the three lines', async () => {
    const errors: string[] = [];
    expect(await backfillTrainingHalfCorners(errors, 1200)).toBe(1200);
    expect(errors).toEqual([]);
    // two earlier syncs took 250 each (a night's share), and this run 1,200
    expect(await count('SELECT count(*) AS n FROM training_results WHERE ch1 IS NOT NULL')).toBe(1700);
    // Matches without full-match corners are not asked about at all: half figures are of no use without them.
    expect(await count('SELECT count(*) AS n FROM training_results WHERE ch IS NULL AND corners_ht_checked = 1')).toBe(0);
    // Train and predict again, as the nightly run does (without logging a run: other tests count those).
    await trainCalibration();
    await pool.query(`UPDATE matches SET analysis_status = NULL, model_version = 0 WHERE ext_id IS NOT NULL AND status = 'upcoming'`);
    const sum = emptySummary();
    await analysePending(sum);
    expect(sum.errors).toEqual([]);
    expect(await count(`SELECT count(*) AS n FROM model_calibration WHERE market LIKE 'ht_corners_over_%'`)).toBe(3);
    const share = Number((await pool.query(`SELECT value FROM model_params WHERE key = 'ht_corner_share_home'`)).rows[0].value);
    expect(share).toBeGreaterThan(0.38);   // the provider's pattern gives each side about 45% of its corners before the break
    expect(share).toBeLessThan(0.52);
    expect(Number((await pool.query(`SELECT value FROM model_params WHERE key = 'ht_corner_disp'`)).rows[0].value)).toBeGreaterThan(4);
    expect(await count(`SELECT count(*) AS n FROM match_predictions WHERE match_id = (SELECT id FROM matches WHERE ext_id = 9001)`)).toBe(27);
  }, 240_000);

  it('settles a 1st-half corners tip, fetching the half figures only for a match that needs them', async () => {
    const id = (await pool.query('SELECT id FROM matches WHERE ext_id = 9004')).rows[0].id;   // 6 + 4 corners, 3 + 2 in the first half
    const outcome = async () => (await pool.query('SELECT tip_outcome FROM matches WHERE id = $1', [id])).rows[0].tip_outcome;
    const tipOn = async (market: string) => {
      await pool.query('DELETE FROM match_predictions WHERE match_id = $1', [id]);
      await pool.query(`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1, $2, 80, true)`, [id, market]);
      await pool.query(`UPDATE matches SET tip_outcome = 'pending', corners_ht_home = NULL, corners_ht_away = NULL, corners_ht_checked_at = NULL WHERE id = $1`, [id]);
    };
    const askedHalf = () => calls.filter((c) => c.startsWith('/fixtures/statistics') && c.includes('half=true'));
    // A tip on a full-match market needs no half figures: nothing is asked.
    await tipOn('corners_over_9_5');
    calls.length = 0;
    await settleCornerTips(emptySummary());
    expect(askedHalf()).toEqual([]);
    // A tip on 1st-half corners is asked about once, and settles from them: 5 corners is over 4.5.
    await tipOn('ht_corners_over_4_5');
    calls.length = 0;
    const sum = emptySummary();
    await settleCornerTips(sum);
    expect(askedHalf()).toHaveLength(1);
    expect(await outcome()).toBe('won');
    expect((await pool.query('SELECT corners_ht_home, corners_ht_away FROM matches WHERE id = $1', [id])).rows[0]).toEqual({ corners_ht_home: 3, corners_ht_away: 2 });
    await tipOn('ht_corners_over_5_5');
    await settleCornerTips(emptySummary());
    expect(await outcome()).toBe('lost');                                // exactly 5 is not over 5.5
    calls.length = 0;
    await settleCornerTips(emptySummary());
    expect(askedHalf()).toEqual([]);                                     // stored: not asked again
  }, 120_000);

  it('settles a corners tip from the corners of the finished match, and waits for them when they are not in yet', async () => {
    const id = (await pool.query('SELECT id FROM matches WHERE ext_id = 9004')).rows[0].id;   // finished 5h ago, 6 + 4 = 10 corners
    const outcome = async () => (await pool.query('SELECT tip_outcome FROM matches WHERE id = $1', [id])).rows[0].tip_outcome;
    const tipOn = async (market: string, corners: boolean) => {
      await pool.query('DELETE FROM match_predictions WHERE match_id = $1', [id]);
      await pool.query(`INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1, $2, 80, true)`, [id, market]);
      await pool.query(`UPDATE matches SET tip_outcome = 'pending', corners_home = $2, corners_away = $3, corners_checked_at = NULL WHERE id = $1`,
        [id, corners ? 6 : null, corners ? 4 : null]);
    };
    // Corners already known: the finished match settles as soon as it is looked at.
    await tipOn('corners_over_9_5', true);
    await upsertFixtures([{ ...fx(9004, 7, 8, -5 * HOUR, 'FT', [2, 1]) }], emptySummary());
    expect(await outcome()).toBe('won');
    await tipOn('corners_over_10_5', true);
    await upsertFixtures([{ ...fx(9004, 7, 8, -5 * HOUR, 'FT', [2, 1]) }], emptySummary());
    expect(await outcome()).toBe('lost'); // exactly 10 corners is not over 10.5
    // Not known yet: the tip stays open until the corners are fetched, then settles.
    await tipOn('corners_over_9_5', false);
    await upsertFixtures([{ ...fx(9004, 7, 8, -5 * HOUR, 'FT', [2, 1]) }], emptySummary());
    expect(await outcome()).toBe('pending');
    calls.length = 0;
    const sum = emptySummary();
    await settleCornerTips(sum);
    expect(calls.filter((c) => c.startsWith('/fixtures?ids=')).length).toBe(1);
    expect(sum.settled).toBe(1);
    expect(await outcome()).toBe('won');
    expect((await pool.query('SELECT corners_home, corners_away FROM matches WHERE id = $1', [id])).rows[0]).toEqual({ corners_home: 6, corners_away: 4 });
    // Settled and stored: nothing more to ask for.
    calls.length = 0;
    await settleCornerTips(emptySummary());
    expect(calls.filter((c) => c.startsWith('/fixtures?ids='))).toEqual([]);
  }, 120_000);

  it('downloads the odds of every bet type in one pass, and keeps only the ones it prices', async () => {
    calls.length = 0;
    const odds = await fetchOdds({ date: '2026-12-20' });
    expect(calls.filter((c) => c.startsWith('/odds'))).toHaveLength(1);                 // not one pass per bet type
    expect(calls.find((c) => c.startsWith('/odds'))).not.toContain('bet=');
    const o = odds.get(9001)!;
    expect(Object.keys(o).sort()).toEqual(['away_win', 'corners_over_9_5', 'draw', 'home_win']);   // bet 999 is dropped
    expect(o.corners_over_9_5!.best).toBe(1.95);
    // Asking for particular bet types still works, one pass each.
    calls.length = 0;
    expect([...(await fetchOdds({ date: '2026-12-20' }, [1])).get(9001)!.home_win ? ['ok'] : []]).toEqual(['ok']);
    expect(calls.filter((c) => c.startsWith('/odds') && c.includes('bet=1'))).toHaveLength(1);
  }, 60_000);

  it('the live poll updates a game in play and settles it when it ends', async () => {
    await pool.query(`UPDATE matches SET kickoff_at = now() - interval '30 minutes' WHERE ext_id = 9003`); // time passes
    fixtures = fixtures.map((f) => (f.fixture.id === 9003 ? fx(9003, 5, 6, -30 * 60_000, '1H', [1, 0]) : f));
    let sum = await liveTick();
    expect(sum.errors).toEqual([]);
    expect((await pool.query('SELECT status, home_score FROM matches WHERE ext_id = 9003')).rows[0]).toMatchObject({ status: 'live', home_score: 1 });
    fixtures = fixtures.map((f) => (f.fixture.id === 9003 ? fx(9003, 5, 6, -2 * HOUR, 'FT', [3, 1]) : f));
    sum = await liveTick();
    expect(sum.errors).toEqual([]);
    expect(sum.settled).toBeGreaterThanOrEqual(1);
    expect(await count(`SELECT count(*) AS n FROM matches WHERE ext_id = 9003 AND status = 'ended' AND tip_outcome IN ('won','lost')`)).toBe(1);
  }, 120_000);

  it('a table that could not be downloaded is kept, and fetched again by a later tick', async () => {
    const points = async () => count('SELECT max(points) AS n FROM standings');
    await pool.query('UPDATE standings SET points = 1');
    await pool.query(`DELETE FROM job_state WHERE key LIKE 'tables%'`);
    tablesDown = true;
    for (let i = 0; i < 4; i++) await liveTick(); // two competitions a tick: all eight have had a turn
    expect(await points()).toBe(1);
    expect(await count(`SELECT count(*) AS n FROM job_state WHERE key LIKE 'tablesOk:%'`)).toBe(0);
    tablesDown = false;
    for (let i = 0; i < 4; i++) expect((await liveTick()).errors).toEqual([]);
    expect(await points()).toBe(30);
    expect(await count(`SELECT count(*) AS n FROM job_state WHERE key LIKE 'tablesOk:%'`)).toBe(8);
    calls.length = 0;
    await liveTick();
    expect(calls.filter((c) => c.startsWith('/standings'))).toEqual([]); // all current: nothing to ask for
  }, 120_000);

  it('asks for a table again after a match, until the provider has had time to include it', () => {
    const now = Date.parse('2026-12-13T20:00:00Z'), ago = (h: number) => now - h * HOUR;
    expect(tableDue(now, null, null)).toBe(true);        // never stored
    expect(tableDue(now, ago(7), null)).toBe(true);      // old
    expect(tableDue(now, ago(2), null)).toBe(false);     // recent, nothing played
    expect(tableDue(now, ago(1), ago(3))).toBe(true);    // stored while the match was on
    expect(tableDue(now, ago(0.2), ago(3))).toBe(false); // asked a moment ago
    expect(tableDue(now, ago(1), ago(8))).toBe(false);   // stored well after the last match
  });

  it('asks about a late or postponed game only now and then, and says when it is postponed', async () => {
    const touched = (minutes: number) => pool.query(
      `UPDATE matches SET kickoff_at = now() - interval '30 minutes', updated_at = now() - interval '${minutes} minutes' WHERE ext_id = 9001`);
    fixtures = fixtures.map((f) => (f.fixture.id === 9001 ? fx(9001, 1, 2, -30 * 60_000, 'PST') : f));
    await touched(2);
    calls.length = 0;
    await scoreTick();
    expect(askedById(9001)).toEqual([]);
    await touched(11);
    await scoreTick();
    expect(askedById(9001)).toHaveLength(1);
    expect((await pool.query('SELECT status, clock FROM matches WHERE ext_id = 9001')).rows[0]).toMatchObject({ status: 'upcoming', clock: 'Postponed' });
    await pool.query(`UPDATE matches SET kickoff_at = now() + interval '5 hours', clock = NULL WHERE ext_id = 9001`);
    fixtures = fixtures.map((f) => (f.fixture.id === 9001 ? upcoming[0] : f));
  }, 120_000);

  it('keeps scores moving while a long job holds the lock', async () => {
    await pool.query(`UPDATE matches SET kickoff_at = now() - interval '20 minutes', status = 'upcoming' WHERE ext_id = 9002`);
    fixtures = fixtures.map((f) => (f.fixture.id === 9002 ? fx(9002, 3, 4, -20 * 60_000, '1H', [2, 0]) : f));
    await pool.query(`INSERT INTO job_state (key, value) VALUES ('lock', now()) ON CONFLICT (key) DO UPDATE SET value = excluded.value`);
    calls.length = 0;
    await runScheduled();
    expect((await pool.query('SELECT status, home_score FROM matches WHERE ext_id = 9002')).rows[0]).toMatchObject({ status: 'live', home_score: 2 });
    expect(calls.filter((c) => c.startsWith('/standings'))).toEqual([]); // nothing but the scores
    await pool.query(`DELETE FROM job_state WHERE key = 'lock'`);
    await pool.query(`UPDATE matches SET kickoff_at = now() + interval '26 hours', status = 'upcoming', home_score = NULL, away_score = NULL, clock = NULL WHERE ext_id = 9002`);
    fixtures = fixtures.map((f) => (f.fixture.id === 9002 ? upcoming[1] : f));
  }, 120_000);

  it('retraining calibrates, predicts upcoming matches again and logs the run', async () => {
    const sum = await retrainModel('manual');
    expect(sum.errors).toEqual([]);
    expect(sum.analysed).toBe(2);
    const run = (await pool.query('SELECT trigger, held_out, repredicted, db_bytes FROM model_runs')).rows[0];
    expect(run).toMatchObject({ trigger: 'manual', repredicted: 2 });
    expect(run.held_out).toBeGreaterThan(500);
    expect(run.db_bytes).toBeGreaterThan(0);
  }, 120_000);

  it('the cron tick starts long jobs as a workflow, one at a time', async () => {
    const started: string[] = [];
    setEnv({ ...env(), SYNC_WORKFLOW: { create: async (o: any) => { started.push(o.params.job); return {}; } } as any });
    await pool.query(`DELETE FROM job_state`);
    await runScheduled();                                     // never synced: full
    await pool.query(`INSERT INTO job_state (key, value) VALUES ('lock', now())`);
    await runScheduled();                                     // one is running: no second job
    expect(started).toEqual(['full']);
    await pool.query(`DELETE FROM job_state`);
    // Each step's result must survive being saved and loaded, as Workflows do.
    const steps: string[] = [];
    const step: Step = async (name, run) => { steps.push(name); return JSON.parse(JSON.stringify(await run())); };
    await runJob('retrain', step);
    expect(steps).toEqual(['start', 'results', 'corners', 'half-time corners', 'calibrate', 'predictions', 'record', 'finish']);
    expect(await count('SELECT count(*) AS n FROM model_runs')).toBe(2);
    expect(await count(`SELECT count(*) AS n FROM job_state WHERE key = 'lock'`)).toBe(0);
  }, 120_000);
});
