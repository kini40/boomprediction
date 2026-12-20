import { z } from 'zod';
import { authenticate } from '../auth';
import { iso, list, query, queryOne, run } from '../db';
import { noContent, type Router } from '../http';
import { addFavourite, dashboard, getFavourites, getPreferences, KINDS, NOTIFY_KINDS, recordView, removeFavourite, saveMatch, setPreferences, unsaveMatch } from '../services/personal';

const favourite = z.object({ kind: z.enum(KINDS), ref: z.string().min(1).max(60) });
const matchParam = z.object({ matchId: z.string().uuid() });
const prefsBody = z.object({
  notify: z.object(Object.fromEntries(NOTIFY_KINDS.map((k) => [k, z.boolean()])) as Record<(typeof NOTIFY_KINDS)[number], z.ZodBoolean>).partial().strict().optional(),
  hideOdds: z.boolean().optional(),
});

export default function personalRoutes(r: Router) {
  const guard = { guard: authenticate };

  r.get('/me/favourites', async ({ auth }) => getFavourites(auth.id), guard);
  r.put('/me/favourites/:kind/:ref', async ({ auth, params }) => {
    const f = favourite.parse(params);
    await addFavourite(auth.id, f.kind, f.ref);
    return noContent();
  }, guard);
  r.delete('/me/favourites/:kind/:ref', async ({ auth, params }) => {
    const f = favourite.parse(params);
    await removeFavourite(auth.id, f.kind, f.ref);
    return noContent();
  }, guard);

  r.get('/me/preferences', async ({ auth }) => getPreferences(auth.id), guard);
  r.patch('/me/preferences', async ({ auth, body }) => setPreferences(auth.id, prefsBody.parse(body)), guard);

  r.get('/me/dashboard', async ({ auth }) => dashboard(auth.id), guard);
  r.get('/me/saved', async ({ auth }) => ({
    ids: (await query<{ match_id: string }>('SELECT match_id FROM saved_matches WHERE user_id = ?', [auth.id])).map((x) => x.match_id),
  }), guard);
  r.put('/me/saved/:matchId', async ({ auth, params }) => { await saveMatch(auth.id, matchParam.parse(params).matchId); return noContent(); }, guard);
  r.delete('/me/saved/:matchId', async ({ auth, params }) => { await unsaveMatch(auth.id, matchParam.parse(params).matchId); return noContent(); }, guard);
  r.post('/me/viewed/:matchId', async ({ auth, params }) => { await recordView(auth.id, matchParam.parse(params).matchId); return noContent(); }, guard);

  r.get('/notifications', async ({ auth }) => ({
    items: (await query(
      `SELECT id, kind, title, body, href, read_at AS "readAt", created_at AS "createdAt" FROM notifications
        WHERE user_id = ? ORDER BY id DESC LIMIT 100`, [auth.id])),
  }), guard);
  r.get('/notifications/unread', async ({ auth }) => ({
    unread: (await queryOne<{ n: number }>('SELECT count(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', [auth.id]))!.n,
  }), guard);
  // With no ids, everything is marked as read.
  r.post('/notifications/read', async ({ auth, body }) => {
    const { ids } = z.object({ ids: z.array(z.number().int()).max(100).optional() }).parse(body ?? {});
    await run(
      `UPDATE notifications SET read_at = ?1 WHERE user_id = ?2 AND read_at IS NULL AND (?3 IS NULL OR id IN (SELECT value FROM json_each(?3)))`,
      [iso(), auth.id, ids ? list(ids) : null]);
    return noContent();
  }, guard);
}
