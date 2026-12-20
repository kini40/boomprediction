/**
 * What the background jobs have to remember between runs (a Worker keeps nothing in memory), and how a long job is
 * started in the background.
 */
import { ago, iso, queryOne, run } from '../db';
import { env } from '../env';

export type JobName = 'full' | 'retrain';

/** A job holding the lock for this long is assumed dead and no longer blocks new ones. */
const STUCK_AFTER_MS = 45 * 60_000;

/** Only one sync or retrain runs at a time. Returns a token to release the lock with, or null when it is taken. */
export async function acquireLock(): Promise<string | null> {
  const token = `${iso()} ${crypto.randomUUID()}`;
  const taken = await run(
    `INSERT INTO job_state (key, value) VALUES ('lock', ?1)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE job_state.value < ?2`,
    [token, ago(STUCK_AFTER_MS)]);
  return taken ? token : null;
}

export async function releaseLock(token: string): Promise<void> {
  await run(`DELETE FROM job_state WHERE key = 'lock' AND value = ?`, [token]);
}

export async function getState(key: string): Promise<string | null> {
  return (await queryOne<{ value: string }>('SELECT value FROM job_state WHERE key = ?', [key]))?.value ?? null;
}

export async function setState(key: string, value: string): Promise<void> {
  await run('INSERT INTO job_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
    [key, value]);
}

export async function isBusy(): Promise<boolean> {
  const lock = await getState('lock');
  return !!lock && lock >= ago(STUCK_AFTER_MS);
}

/** Starts the job as a Cloudflare Workflow. False where there is no Workflow binding (tests, local scripts). */
export async function startJob(job: JobName): Promise<boolean> {
  const workflow = env().SYNC_WORKFLOW;
  if (!workflow) return false;
  await workflow.create({ params: { job } });
  return true;
}
