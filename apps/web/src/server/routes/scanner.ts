import { z } from 'zod';
import { authenticate, authIfSent } from '../auth';
import { iso, query, queryOne, run } from '../db';
import { noContent, type Router } from '../http';
import { filterSchema, usesAdvanced } from '../../lib/scanner';
import { assertPro, proFeature } from '../lib/entitlements';
import { badRequest, notFound } from '../lib/errors';
import { recordAi, reserveAi } from '../lib/usage';
import { filtersFromQuestion, scan, scanLeagues } from '../services/scanner';

const MAX_SAVED = 20;
const tzSchema = z.object({ tz: z.coerce.number().int().min(-900).max(900).default(0) });
const byId = z.object({ id: z.string().uuid() });
const saveBody = z.object({ name: z.string().trim().min(1).max(60), filters: filterSchema.strict(), notify: z.boolean().default(false) });

const dto = (s: any) => ({
  id: s.id, name: s.name, filters: JSON.parse(s.filters), notify: !!s.notify, lastRunAt: s.last_run_at, createdAt: s.created_at,
});

async function own(userId: string, params: unknown) {
  const { id } = byId.parse(params);
  const s = await queryOne('SELECT * FROM saved_searches WHERE id = ? AND user_id = ?', [id, userId]);
  if (!s) throw notFound('Saved search not found');
  return s;
}

export default function scannerRoutes(r: Router) {
  // Anyone can scan with the basic filters; asking for an advanced one needs a plan, whatever the page shows.
  r.get('/scanner', async ({ query: input, auth }) => {
    const { tz } = tzSchema.parse(input);
    const filters = filterSchema.parse(input);
    if (usesAdvanced(filters)) await assertPro(auth, 'advancedFilters');
    return { filters, ...(await scan(filters, { tz })) };
  }, { guard: authIfSent });

  r.get('/scanner/leagues', async () => ({ items: await scanLeagues() }));

  r.post('/scanner/ask', async ({ auth, body }) => {
    const { question } = z.object({ question: z.string().trim().min(3).max(300) }).parse(body);
    const usage = await reserveAi(auth.id, 'scan');
    const { used, ...result } = await filtersFromQuestion(question);
    await recordAi(usage, result.source, used);
    return result;
  }, { guard: proFeature('aiScanner'), limit: 'ai' });

  r.get('/scanner/searches', async ({ auth }) => ({
    items: (await query('SELECT * FROM saved_searches WHERE user_id = ? ORDER BY created_at DESC', [auth.id])).map(dto),
  }), { guard: authenticate });

  r.post('/scanner/searches', async ({ auth, body }) => {
    const b = saveBody.parse(body);
    const row = await queryOne(
      `INSERT INTO saved_searches (id, user_id, name, filters, notify)
       SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT count(*) FROM saved_searches WHERE user_id = ?2) < ${MAX_SAVED} RETURNING *`,
      [crypto.randomUUID(), auth.id, b.name, JSON.stringify(b.filters), b.notify]);
    if (!row) throw badRequest(`You can keep up to ${MAX_SAVED} saved searches. Delete one first.`, 'TOO_MANY');
    return { search: dto(row) };
  }, { guard: proFeature('savedSearches') });

  r.patch('/scanner/searches/:id', async ({ auth, params, body }) => {
    const s = await own(auth.id, params);
    const { notify } = z.object({ notify: z.boolean() }).parse(body);
    await run('UPDATE saved_searches SET notify = ? WHERE id = ?', [notify, s.id]);
    return { search: dto({ ...s, notify }) };
  }, { guard: proFeature('savedSearches') });

  r.post('/scanner/searches/:id/run', async ({ auth, params, query: input }) => {
    const s = await own(auth.id, params);
    const filters = filterSchema.parse(JSON.parse(s.filters));
    await run('UPDATE saved_searches SET last_run_at = ? WHERE id = ?', [iso(), s.id]);
    return { filters, ...(await scan(filters, { tz: tzSchema.parse(input).tz })) };
  }, { guard: proFeature('savedSearches') });

  // Removing your own search never needs a plan.
  r.delete('/scanner/searches/:id', async ({ auth, params }) => {
    const s = await own(auth.id, params);
    await run('DELETE FROM saved_searches WHERE id = ?', [s.id]);
    return noContent();
  }, { guard: authenticate });
}
