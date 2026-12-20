import { handle } from '../src/server/app';
import { env } from '../src/server/env';

/** Calls the API the way a browser would, without a server. */
export type App = {
  inject(o: { method: string; url: string; payload?: unknown; headers?: Record<string, string> }): Promise<{
    statusCode: number; body: string; headers: Record<string, string>; json(): any;
  }>;
  close(): Promise<void>;
};
let n = 0;

export async function makeApp(): Promise<App> {
  return {
    async inject({ method, url, payload, headers = {} }) {
      const h = new Headers(headers);
      let body: BodyInit | undefined;
      if (Buffer.isBuffer(payload)) body = new Uint8Array(payload);
      else if (payload !== undefined) { body = JSON.stringify(payload); h.set('content-type', 'application/json'); }
      const res = await handle(new Request(`http://test.local${url}`, { method, headers: h, body }));
      const text = await res.text();
      return { statusCode: res.status, body: text, headers: Object.fromEntries(res.headers), json: () => JSON.parse(text) };
    },
    async close() {},
  };
}

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ','now'`;
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$/;

/**
 * Test data is written with short Postgres-style SQL ($1, now(), intervals); this turns it into SQLite and hands dates
 * back as Date objects.
 */
export async function sql(text: string, params: unknown[] = []): Promise<{ rows: any[]; rowCount: number }> {
  const translated = text
    .replace(/now\(\) - \((\$\d+) \|\| ' hours'\)::interval/g, `${NOW}, (-CAST($1 AS REAL)) || ' hours')`)
    .replace(/now\(\) ([+-]) interval '(\d+ \w+)'/g, `${NOW}, '$1$2')`)
    .replace(/now\(\)/g, `${NOW})`)
    .replace(/gen_random_uuid\(\)/g, 'lower(hex(randomblob(16)))')
    .replace(/= ANY\((\$\d+)(::\w+\[\])?\)/g, 'IN (SELECT value FROM json_each($1))')
    .replace(/::\w+(\[\])?/g, '')
    .replace(/\$(\d+)/g, '?$1');
  const values = params.map((v) => (v instanceof Date ? v.toISOString() : Array.isArray(v) ? JSON.stringify(v)
    : typeof v === 'boolean' ? Number(v) : v ?? null));
  const res = await env().DB.prepare(translated).bind(...values).all<any>();
  const rows = res.results.map((r) => Object.fromEntries(
    Object.entries(r).map(([k, v]) => [k, typeof v === 'string' && ISO.test(v) ? new Date(v) : v])));
  return { rows, rowCount: rows.length || res.meta.changes };
}
export const pool = { query: sql };

export async function register(app: App, label = 'user') {
  const email = `${label}${++n}-${Date.now()}@test.dev`;
  const res = await app.inject({
    method: 'POST', url: '/api/v1/auth/register',
    payload: { name: 'Test User', email, password: 'Passw0rd!x' },
  });
  const body = res.json();
  return { email, password: 'Passw0rd!x', ...body } as {
    email: string; password: string; accessToken: string; refreshToken: string; user: { id: string };
  };
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

export async function registerAdmin(app: App) {
  const u = await register(app, 'admin');
  await sql(`UPDATE users SET role = 'admin' WHERE id = $1`, [u.user.id]);
  return u;
}

/** Minimal sports fixture: a league, two teams and one match with a selected tip. */
export async function makeMatch(opts: {
  sport?: string; status?: string; home?: number | null; away?: number | null;
  market?: string; confidence?: number;
} = {}) {
  const sport = opts.sport ?? 'football';
  const slug = `lg-${++n}-${Date.now()}`;
  const league = (await sql(
    `INSERT INTO leagues (slug, name, sport) VALUES ($1, $2, $3) RETURNING id`, [slug, `League ${n}`, sport])).rows[0].id;
  const team = async (name: string) => (await sql(
    `INSERT INTO teams (name, sport, league_id) VALUES ($1, $2, $3) RETURNING id`, [`${name} ${n}-${Date.now()}`, sport, league])).rows[0].id;
  const h = await team('Home'), a = await team('Away');
  const m = (await sql(
    `INSERT INTO matches (sport, league_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score)
     VALUES ($1,$2,$3,$4, now(), $5, $6, $7) RETURNING id`,
    [sport, league, h, a, opts.status ?? 'upcoming', opts.home ?? null, opts.away ?? null])).rows[0].id as string;
  await sql(
    `INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1,$2,$3,true)`,
    [m, opts.market ?? 'home_win', opts.confidence ?? 70]);
  return m;
}

export function multipart(filename: string, mime: string, data: Buffer) {
  const boundary = '----premierpredictz' + Math.random().toString(16).slice(2);
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { body, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}
