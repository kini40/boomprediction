/**
 * Small helpers over Cloudflare D1 (SQLite). Two limits shape how the callers use them:
 *  - a query takes at most 100 bound parameters, so lists are passed as one JSON parameter and read with `json_each`;
 *  - one Worker run may make 1,000 queries, but a `batch` counts as one, so bulk writes go through `batch`.
 */
import type { D1PreparedStatement } from '@cloudflare/workers-types';
import { env } from './env';

export type Statement = [sql: string, params?: unknown[]];

const bindable = (v: unknown) => (v === undefined ? null : v);

export function prepare(sql: string, params: unknown[] = []): D1PreparedStatement {
  const statement = env().DB.prepare(sql);
  return params.length ? statement.bind(...params.map(bindable)) : statement;
}

export async function query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await prepare(sql, params).all<T>()).results;
}

export async function queryOne<T = any>(sql: string, params: unknown[] = []): Promise<T | null> {
  return (await query<T>(sql, params))[0] ?? null;
}

/** For statements that return no rows. Gives back how many rows were changed. */
export async function run(sql: string, params: unknown[] = []): Promise<number> {
  return (await prepare(sql, params).run()).meta.changes;
}

/** Runs the statements in order in one transaction: either all of them apply or none does. Returns each one's result. */
export async function batch(statements: Statement[]): Promise<{ rows: any[]; changes: number }[]> {
  if (!statements.length) return [];
  const results = await env().DB.batch(statements.map(([sql, params]) => prepare(sql, params)));
  return results.map((r) => ({ rows: (r.results ?? []) as any[], changes: r.meta.changes }));
}

/** For large reads: rows as arrays in column order, which costs much less memory than objects. */
export async function queryRaw<T extends unknown[]>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await prepare(sql, params).raw()) as T[];
}

/** A list as one bound parameter: `WHERE id IN (SELECT value FROM json_each(?))`. */
export const list = (values: readonly unknown[]) => JSON.stringify(values);

/** Splits work so one statement's JSON parameter stays well under D1's 2 MB value limit. */
export function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Column `i` of a row passed as a JSON array through `json_each`. */
export const col = (i: number) => `json_extract(value, '$[${i}]')`;

export const isUniqueViolation = (e: unknown) => /UNIQUE constraint failed/i.test((e as Error)?.message ?? '');
export const isForeignKeyViolation = (e: unknown) => /FOREIGN KEY constraint failed/i.test((e as Error)?.message ?? '');

// ---------------------------------------------------------------- time
// Instants are stored as ISO-8601 UTC text with milliseconds, so comparing the text compares the times.

export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export const iso = (at: number | string | Date = Date.now()) => new Date(at).toISOString();
/** The instant `ms` before now. */
export const ago = (ms: number) => iso(Date.now() - ms);
/** The instant `ms` after now. */
export const ahead = (ms: number) => iso(Date.now() + ms);
