import { z } from 'zod';
import { authenticate } from '../auth';
import { queryOne, run } from '../db';
import { noContent, type Router } from '../http';
import { proFeature } from '../lib/entitlements';
import { notFound } from '../lib/errors';
import { MARKETS } from '../lib/markets';
import { recordAi, reserveAi } from '../lib/usage';
import { accumulator, analyseRisk } from '../services/assistants';
import { createSlip, deleteSlip, listSlips, quotePicks, sharedSlip, updateSlip } from '../services/slips';

const MAX_LEGS = 20;
const selections = z.array(z.object({ matchId: z.string().uuid(), market: z.enum(MARKETS) })).min(1).max(MAX_LEGS);
const stake = z.number().positive().max(1_000_000).nullable().optional();
const saveBody = z.object({ name: z.string().trim().min(1).max(60), stake, selections });
const byId = z.object({ id: z.string().uuid() });
const accumulatorBody = z.object({
  legs: z.number().int().min(2).max(8),
  minProbability: z.number().int().min(50).max(95).default(60),
  when: z.enum(['today', 'tomorrow', 'week']).optional(),
  market: z.enum(MARKETS).optional(),
  tz: z.number().int().min(-900).max(900).default(0),
});

async function ownId(userId: string, params: unknown) {
  const { id } = byId.parse(params);
  if (!(await queryOne('SELECT 1 AS n FROM slips WHERE id = ? AND user_id = ?', [id, userId]))) throw notFound('Slip not found');
  return id;
}

export default function slipRoutes(r: Router) {
  // The sums for a slip being built. Nothing is stored, so no account is needed.
  r.post('/slips/quote', async ({ body }) => {
    const b = z.object({ selections, stake }).parse(body);
    return quotePicks(b.selections, b.stake);
  });

  r.get('/slips', async ({ auth }) => ({ items: await listSlips(auth.id) }), { guard: authenticate });
  r.post('/slips', async ({ auth, body }) => {
    const b = saveBody.parse(body);
    return { slip: await createSlip(auth.id, b.name, b.stake ?? null, b.selections) };
  }, { guard: authenticate });
  r.put('/slips/:id', async ({ auth, params, body }) => {
    const id = await ownId(auth.id, params);
    const b = saveBody.parse(body);
    return { slip: await updateSlip(auth.id, id, b.name, b.stake ?? null, b.selections) };
  }, { guard: authenticate });
  r.delete('/slips/:id', async ({ auth, params }) => {
    await deleteSlip(auth.id, await ownId(auth.id, params));
    return noContent();
  }, { guard: authenticate });

  r.post('/slips/:id/share', async ({ auth, params }) => {
    const id = await ownId(auth.id, params);
    const fresh = crypto.randomUUID().replace(/-/g, '');
    const row = await queryOne<{ share_token: string }>('UPDATE slips SET share_token = coalesce(share_token, ?) WHERE id = ? RETURNING share_token', [fresh, id]);
    return { token: row!.share_token };
  }, { guard: authenticate });
  r.delete('/slips/:id/share', async ({ auth, params }) => {
    await run('UPDATE slips SET share_token = NULL WHERE id = ?', [await ownId(auth.id, params)]);
    return noContent();
  }, { guard: authenticate });

  // Anyone with the link. The stake and anything about the owner stay private.
  r.get('/shared/slips/:token', async ({ params }) => {
    const { token } = z.object({ token: z.string().regex(/^[a-f0-9]{32}$/) }).parse(params);
    const s = await sharedSlip(token);
    if (!s) throw notFound('This slip is no longer shared');
    const { name, status, createdAt, selections: sel, combinedProbability, combinedOdds, warnings } = s;
    return { slip: { name, status, createdAt, selections: sel, combinedProbability, combinedOdds, warnings } };
  });

  r.post('/ai/accumulator', async ({ auth, body }) => {
    const input = accumulatorBody.parse(body);
    const usage = await reserveAi(auth.id, 'accumulator');
    const { used, ...result } = await accumulator(input);
    await recordAi(usage, result.explanationSource, used);
    return result;
  }, { guard: proFeature('accumulator'), limit: 'ai' });

  r.post('/ai/risk', async ({ auth, body }) => {
    const b = z.object({ selections }).parse(body);
    const usage = await reserveAi(auth.id, 'risk');
    const { used, ...result } = await analyseRisk(b.selections);
    await recordAi(usage, result.explanationSource, used);
    return result;
  }, { guard: proFeature('riskAnalyzer'), limit: 'ai' });
}
