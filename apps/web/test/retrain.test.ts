import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool } from './helpers';
import { dailyRunDue, latestCutoff } from '../src/server/lib/schedule';
import { makeApp, type App } from './helpers';

const at = (iso: string) => Date.parse(iso);

describe('daily retraining schedule', () => {
  it('the cut-off is the latest 03:00 UTC that has passed', () => {
    expect(latestCutoff(at('2026-12-11T09:00:00Z'), 3)).toBe(at('2026-12-11T03:00:00Z'));
    expect(latestCutoff(at('2026-12-11T02:59:00Z'), 3)).toBe(at('2026-12-10T03:00:00Z'));
    expect(latestCutoff(at('2026-12-11T03:00:00Z'), 3)).toBe(at('2026-12-11T03:00:00Z'));
  });

  it('is due once per day: not before the hour, once after it, not again until the next hour', () => {
    const lastRun = at('2026-12-11T03:20:00Z');
    expect(dailyRunDue(at('2026-12-11T03:30:00Z'), 3, lastRun)).toBe(false);   // already ran today
    expect(dailyRunDue(at('2026-12-11T23:00:00Z'), 3, lastRun)).toBe(false);
    expect(dailyRunDue(at('2026-12-12T02:59:00Z'), 3, lastRun)).toBe(false);   // next cut-off not reached
    expect(dailyRunDue(at('2026-12-12T03:00:00Z'), 3, lastRun)).toBe(true);
    expect(dailyRunDue(at('2026-12-11T04:00:00Z'), 3, at('2026-12-10T05:00:00Z'))).toBe(true); // yesterday's run only
    expect(dailyRunDue(at('2026-12-11T04:00:00Z'), 3, null)).toBe(true);        // never ran
  });

  it('catches up after a night asleep', () => {
    // last run at 03:10 on the 10th; the computer woke at 11:00 on the 11th -> due straight away
    expect(dailyRunDue(at('2026-12-11T11:00:00Z'), 3, at('2026-12-10T03:10:00Z'))).toBe(true);
  });
});

describe('GET /stats/model-runs', () => {
  let app: App;
  beforeAll(async () => { app = await makeApp(); });
  afterAll(async () => { await app.close(); });

  it('lists the retraining history newest first', async () => {
    await pool.query(`DELETE FROM model_runs`);
    await pool.query(`INSERT INTO model_runs (ran_at, trigger, new_results, leagues, held_out, brier_raw, brier_cal, rho, repredicted, accuracy_30d, settled_30d)
                      VALUES ('2026-12-09T03:10:00Z','nightly',120,40,9000,0.215,0.211,-0.035,310,61.2,80),
                             ('2026-12-10T03:12:00Z','nightly',95,38,9100,0.214,0.210,-0.034,295,63.5,96)`);
    const items = (await app.inject({ method: 'GET', url: '/api/v1/stats/model-runs' })).json().items;
    expect(items.map((r: any) => r.newResults)).toEqual([95, 120]);
    expect(items[0]).toMatchObject({ trigger: 'nightly', heldOut: 9100, brierCalibrated: 0.21, accuracy30d: 63.5, settled30d: 96, repredicted: 295 });
  });
});
