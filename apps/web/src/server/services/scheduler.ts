/** Decides what the two-minute cron trigger does, and runs the long jobs step by step. */
import { HOUR, iso } from '../db';
import { config } from '../env';
import { footballApiEnabled, requestsRemaining } from '../lib/footballApi';
import {
  emptySummary, fullPhases, liveTick, retrainDue, retrainPhases, scoreTick, type JobState, type SyncSummary,
} from './footballSync';
import { acquireLock, getState, isBusy, releaseLock, setState, startJob, type JobName } from './jobs';

function report(name: string, s: SyncSummary) {
  if (s.fixtures || s.errors.length) {
    console.log(`[sync:${name}] fixtures=${s.fixtures} standings=${s.standings} scorers=${s.scorers} trained=${s.trainedLeagues} newResults=${s.trainingResults} analysed=${s.analysed} odds=${s.odds} insights=${s.insights} lineups=${s.lineups} settled=${s.settled} errors=${s.errors.length} left=${s.requestsRemaining}`);
  }
  for (const e of s.errors) console.error(`[sync:${name}] ${e}`);
}

/**
 * Full refresh every 6 hours, retraining once a day after RETRAIN_HOUR_UTC, otherwise the live-score poll. While a long
 * job is starting or running, the scores are still updated.
 */
export async function runScheduled(): Promise<void> {
  if (!config.SYNC_ENABLED || !footballApiEnabled()) return;
  const scoresOnly = async () => report('scores', await scoreTick());
  if (await isBusy()) return scoresOnly();
  const since = async (key: string) => {
    const at = await getState(key);
    return at ? Date.now() - Date.parse(at) : Infinity;
  };
  const sinceFull = await since('lastFullAt');
  if (sinceFull > 6 * HOUR) { await startJob('full'); return scoresOnly(); }
  // A failed retrain is tried again after an hour, not on the next tick.
  if (sinceFull > 10 * 60_000 && (await since('lastRetrainTry')) > HOUR && (await retrainDue())) {
    await setState('lastRetrainTry', iso());
    await startJob('retrain');
    return scoresOnly();
  }
  report('live', await liveTick());
}

export type Step = <T>(name: string, run: () => Promise<T>) => Promise<T>;

/** Runs a job under the lock, one Workflow step per phase. */
export async function runJob(job: JobName, step: Step): Promise<void> {
  const lock = await step('start', async () => {
    const token = await acquireLock();
    if (token && job === 'full') await setState('lastFullAt', iso());
    return token;
  });
  if (!lock) return;
  let sum: SyncSummary = emptySummary();
  let state: JobState = {};
  try {
    for (const [name, phase] of job === 'full' ? fullPhases() : retrainPhases('nightly')) {
      ({ sum, state } = await step(name, async () => {
        const next = { sum: structuredClone(sum), state: structuredClone(state) };
        await phase(next.sum, next.state);
        next.sum.errors = next.sum.errors.slice(-50);
        next.sum.requestsRemaining = requestsRemaining();
        return next;
      }));
    }
  } finally {
    await step('finish', async () => {
      report(job, sum);
      await releaseLock(lock);
      return true;
    });
  }
}
