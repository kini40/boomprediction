/** Daily limits on AI requests: per person, and across the whole site so heavy use cannot run up the bill. */
import { DAY, iso, queryOne, run } from '../db';
import { config } from '../env';
import type { TokensUsed } from '../services/llm';
import { AppError } from './errors';

export type AiKind = 'chat' | 'analysis' | 'comparison' | 'scan' | 'accumulator' | 'risk';

const today = () => Math.floor(Date.now() / DAY) * DAY;

export async function aiAllowance(userId: string) {
  const used = (await queryOne<{ n: number }>('SELECT count(*) AS n FROM ai_usage WHERE user_id = ? AND created_at >= ?', [userId, iso(today())]))!.n;
  return { used, limit: config.AI_DAILY_LIMIT_PRO, resetsAt: iso(today() + DAY) };
}

/**
 * Takes one request from today's allowance, or throws 429. Counting and taking happen in one statement, so requests sent
 * at the same moment cannot get past the limit together.
 */
export async function reserveAi(userId: string, kind: AiKind): Promise<number> {
  const limit = config.AI_DAILY_LIMIT_PRO;
  const row = await queryOne<{ id: number }>(
    `INSERT INTO ai_usage (user_id, kind)
     SELECT ?1, ?2
      WHERE (SELECT count(*) FROM ai_usage WHERE user_id = ?1 AND created_at >= ?3) < ?4
        AND (SELECT count(*) FROM ai_usage WHERE created_at >= ?3) < ?5
     RETURNING id`, [userId, kind, iso(today()), limit, config.AI_DAILY_LIMIT_TOTAL]);
  if (row) return row.id;
  const mine = await aiAllowance(userId);
  throw new AppError(429, 'AI_LIMIT', mine.used >= mine.limit
    ? `You have used today's ${mine.limit} AI requests. They reset at midnight UTC.`
    : 'The AI features are very busy today. Please try again tomorrow.');
}

export async function recordAi(id: number, source: string, used?: TokensUsed) {
  await run('UPDATE ai_usage SET source = ?, input_tokens = ?, output_tokens = ? WHERE id = ?', [source, used?.input ?? 0, used?.output ?? 0, id]);
}
