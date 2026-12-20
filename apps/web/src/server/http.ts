/** A small router over the standard Request and Response objects, for the API served by one Next.js route handler. */
import { ZodError } from 'zod';
import { env } from './env';
import { AppError } from './lib/errors';
import type { AuthUser } from './auth';

export const MAX_JSON_BYTES = 1_000_000;

export interface Ctx {
  req: Request;
  params: Record<string, string>;
  query: Record<string, string>;
  /** Parsed JSON body, or undefined when the request has none. */
  body: unknown;
  /** Set by the auth guards. */
  auth: AuthUser;
}

export type Guard = (ctx: Ctx) => Promise<void>;
type Handler = (ctx: Ctx) => Promise<unknown>;
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export interface RouteOpts {
  guard?: Guard;
  /** A stricter per-address limit on top of the general one. */
  limit?: 'auth' | 'ai';
  /** The handler reads the request body itself (file uploads). */
  rawBody?: boolean;
}

interface Route extends RouteOpts {
  method: Method;
  parts: string[];
  handler: Handler;
}

export const json = (data: unknown, status = 200) => Response.json(data, { status });
export const noContent = () => new Response(null, { status: 204 });

export class Router {
  private routes: Route[] = [];

  private add(method: Method, path: string, handler: Handler, opts: RouteOpts = {}) {
    this.routes.push({ method, parts: path.split('/').filter(Boolean), handler, ...opts });
  }
  get(path: string, handler: Handler, opts?: RouteOpts) { this.add('GET', path, handler, opts); }
  post(path: string, handler: Handler, opts?: RouteOpts) { this.add('POST', path, handler, opts); }
  put(path: string, handler: Handler, opts?: RouteOpts) { this.add('PUT', path, handler, opts); }
  patch(path: string, handler: Handler, opts?: RouteOpts) { this.add('PATCH', path, handler, opts); }
  delete(path: string, handler: Handler, opts?: RouteOpts) { this.add('DELETE', path, handler, opts); }

  /** An exact segment beats a `:name` one, so `/matches/groups` is not read as a match id. */
  private find(method: string, parts: string[]): { route: Route; params: Record<string, string> } | null {
    let best: { route: Route; params: Record<string, string>; named: number } | null = null;
    for (const route of this.routes) {
      if (route.method !== method || route.parts.length !== parts.length) continue;
      const params: Record<string, string> = {};
      let named = 0;
      const fits = route.parts.every((p, i) => {
        if (!p.startsWith(':')) return p === parts[i];
        named++;
        try { params[p.slice(1)] = decodeURIComponent(parts[i]); } catch { return false; }
        return true;
      });
      if (fits && (!best || named < best.named)) best = { route, params, named };
    }
    return best;
  }

  /** Handles a request whose path, below the API prefix, is `path`. */
  async handle(req: Request, path: string): Promise<Response> {
    try {
      const found = this.find(req.method, path.split('/').filter(Boolean));
      if (!found) return fail(404, 'NOT_FOUND', 'Route not found');
      const { route, params } = found;
      await rateLimit(req, route.limit);
      const ctx: Ctx = {
        req, params,
        query: Object.fromEntries(new URL(req.url).searchParams),
        body: route.rawBody ? undefined : await readJson(req),
        auth: undefined as unknown as AuthUser,
      };
      if (route.guard) await route.guard(ctx);
      const out = await route.handler(ctx);
      return secure(out instanceof Response ? out : json(out));
    } catch (e) {
      return secure(errorResponse(e));
    }
  }
}

async function readJson(req: Request): Promise<unknown> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  if (Number(req.headers.get('content-length') ?? 0) > MAX_JSON_BYTES) {
    throw new AppError(413, 'BODY_TOO_LARGE', 'Request body is too large');
  }
  const text = await req.text();
  if (!text) return undefined;
  if (text.length > MAX_JSON_BYTES) throw new AppError(413, 'BODY_TOO_LARGE', 'Request body is too large');
  try { return JSON.parse(text); } catch { throw new AppError(400, 'BAD_REQUEST', 'Request body is not valid JSON'); }
}

/** Per-address limits, enforced by Cloudflare's rate limiting bindings (absent in tests). */
async function rateLimit(req: Request, kind?: 'auth' | 'ai'): Promise<void> {
  const address = req.headers.get('cf-connecting-ip');
  if (!address) return;
  const { RATE_LIMIT_API, RATE_LIMIT_AUTH, RATE_LIMIT_AI } = env();
  const limiters = [RATE_LIMIT_API, kind === 'auth' ? RATE_LIMIT_AUTH : kind === 'ai' ? RATE_LIMIT_AI : undefined];
  for (const limiter of limiters) {
    if (limiter && !(await limiter.limit({ key: address })).success) {
      throw new AppError(429, 'RATE_LIMITED', 'Too many requests, slow down');
    }
  }
}

function secure(res: Response): Response {
  res.headers.set('x-content-type-options', 'nosniff');
  res.headers.set('referrer-policy', 'no-referrer');
  if (!res.headers.has('cache-control')) res.headers.set('cache-control', 'no-store');
  return res;
}

const fail = (status: number, code: string, message: string, details?: unknown) =>
  json({ error: { code, message, details } }, status);

function errorResponse(e: unknown): Response {
  if (e instanceof ZodError) {
    return fail(400, 'VALIDATION_ERROR', 'Invalid request', e.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  if (e instanceof AppError) return fail(e.status, e.code, e.message, e.details);
  console.error(e);
  return fail(500, 'INTERNAL', 'Something went wrong');
}
