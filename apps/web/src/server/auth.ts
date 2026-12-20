/** Access tokens (HS256 JWT) and the guards that routes use. */
import { jwtVerify, SignJWT } from 'jose';
import { config } from './env';
import { queryOne } from './db';
import type { Ctx } from './http';
import { forbidden, unauthorized } from './lib/errors';

export interface AuthUser {
  id: string;
  role: 'user' | 'admin';
  email: string;
  name: string;
}

const key = () => new TextEncoder().encode(config.JWT_SECRET);

export function signAccessToken(user: { id: string; role: string }): Promise<string> {
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${config.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(key());
}

async function loadUser(req: Request): Promise<AuthUser> {
  const token = /^Bearer (\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  let id: string | undefined;
  try {
    if (token) id = (await jwtVerify(token, key(), { algorithms: ['HS256'] })).payload.sub;
  } catch {
    /* falls through to the error below */
  }
  if (!id) throw unauthorized('Invalid or expired token', 'INVALID_TOKEN');
  // Role and existence always come from the DB, not the token, so demotions/deletions apply at once.
  const user = await queryOne<AuthUser>('SELECT id, role, email, name FROM users WHERE id = ?', [id]);
  if (!user) throw unauthorized('Account no longer exists', 'INVALID_TOKEN');
  return user;
}

export async function authenticate(ctx: Ctx) {
  ctx.auth = await loadUser(ctx.req);
}

export async function optionalAuth(ctx: Ctx) {
  if (!ctx.req.headers.get('authorization')) return;
  try {
    ctx.auth = await loadUser(ctx.req);
  } catch {
    /* treat as anonymous */
  }
}

/**
 * For public pages with a Pro part: no token is fine, but a bad or expired one is a 401 (not silently anonymous), so the
 * app renews it and a member does not lose their Pro view.
 */
export async function authIfSent(ctx: Ctx) {
  if (ctx.req.headers.get('authorization')) await authenticate(ctx);
}

export async function requireAdmin(ctx: Ctx) {
  ctx.auth = await loadUser(ctx.req);
  if (ctx.auth.role !== 'admin') throw forbidden('Admin access required', 'ADMIN_REQUIRED');
}

