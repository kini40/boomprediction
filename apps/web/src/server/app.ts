/** The API. One function takes a Request and returns a Response, so Next.js and the tests call it the same way. */
import { queryOne } from './db';
import { Router } from './http';
import adminRoutes from './routes/admin';
import aiRoutes from './routes/ai';
import scannerRoutes from './routes/scanner';
import slipRoutes from './routes/slips';
import authRoutes from './routes/auth';
import leagueRoutes from './routes/leagues';
import matchRoutes from './routes/matches';
import meRoutes from './routes/me';
import personalRoutes from './routes/personal';
import postRoutes from './routes/posts';
import subscriptionRoutes from './routes/subscription';
import { serveUpload } from './uploads';

const router = new Router();
for (const routes of [authRoutes, meRoutes, subscriptionRoutes, matchRoutes, leagueRoutes, postRoutes, aiRoutes, scannerRoutes, slipRoutes, personalRoutes, adminRoutes]) {
  routes(router);
}

export async function handle(req: Request): Promise<Response> {
  const { pathname } = new URL(req.url);
  if (pathname.startsWith('/api/v1/')) return router.handle(req, pathname.slice('/api/v1'.length));
  if (pathname.startsWith('/uploads/') && req.method === 'GET') return serveUpload(pathname.slice('/uploads/'.length));
  if (pathname === '/health') {
    await queryOne('SELECT 1 AS ok');
    return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
  }
  return Response.json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }, { status: 404 });
}
