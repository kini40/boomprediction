/**
 * One-off: copies the old PostgreSQL database and uploaded images into D1 and R2.
 *
 *   npm run db:from-postgres -w @premierpredictz/web               into the local database
 *   npm run db:from-postgres -w @premierpredictz/web -- --remote   into the database on Cloudflare
 *
 * PostgreSQL is only read. The D1 tables are emptied first. Apply the schema before running it (`npm run db:migrate`).
 * Settings: DATABASE_URL (old database), OLD_UPLOADS (old uploads folder).
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { batch, chunks, col, list, query, run as execute } from '../src/server/db';
import { env } from '../src/server/env';
import { remote, run } from './run';

const root = path.resolve(__dirname, '..');
const url = process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5433/probet';
const uploads = process.env.OLD_UPLOADS ?? path.resolve(root, '../api/uploads');
/** Images used to be addressed through the API server; they are now paths on the site itself. */
const OLD_IMAGE_HOST = /https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/uploads\//g;

const convert = (v: unknown): unknown => {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'boolean') return Number(v);
  if (v !== null && typeof v === 'object') return JSON.stringify(v).replace(OLD_IMAGE_HOST, '/uploads/');
  return typeof v === 'string' ? v.replace(OLD_IMAGE_HOST, '/uploads/') : v;
};

run(async () => {
  const source = new pg.Client({ connectionString: url });
  await source.connect();
  try {
    // The migration file lists tables so that every table comes after the ones it refers to.
    const schema = fs.readFileSync(path.join(root, 'migrations', '0001_init.sql'), 'utf8');
    const tables = [...schema.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(\w+)/g)].map((m) => m[1]).filter((t) => t !== 'job_state');
    await batch([...tables].reverse().map((t) => [`DELETE FROM ${t}`]));

    for (const table of tables) {
      const theirs = new Set((await source.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`, [table])).rows.map((r) => r.column_name));
      if (!theirs.size) { console.log(`${table.padEnd(22)} not in the old database`); continue; }
      const columns = (await query<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`)).map((c) => c.name).filter((c) => theirs.has(c));
      const { rows } = await source.query({ text: `SELECT ${columns.map((c) => `"${c}"`).join(', ')} FROM ${table}`, rowMode: 'array' });
      for (const part of chunks(rows as unknown[][], 500)) {
        await execute(
          `INSERT INTO ${table} (${columns.join(', ')}) SELECT ${columns.map((_, i) => col(i)).join(', ')} FROM json_each(?)`,
          [list(part.map((r) => r.map(convert)))]);
      }
      const [{ n }] = await query<{ n: number }>(`SELECT count(*) AS n FROM ${table}`);
      console.log(`${table.padEnd(22)} ${String(rows.length).padStart(7)} -> ${n}`);
      if (n !== rows.length) throw new Error(`${table}: copied ${n} of ${rows.length} rows`);
    }

    let images = 0;
    for (const name of fs.existsSync(uploads) ? fs.readdirSync(uploads) : []) {
      const type = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }[path.extname(name)];
      if (!type) continue;
      const data = fs.readFileSync(path.join(uploads, name));
      await env().MEDIA.put(`uploads/${name}`, data as never, { httpMetadata: { contentType: type } });
      images++;
    }
    // Cover images of the sample posts are plain files the dev server serves.
    const samples = path.join(uploads, 'seed');
    if (!remote && fs.existsSync(samples)) fs.cpSync(samples, path.join(root, 'public/uploads/seed'), { recursive: true });
    console.log(`Images copied: ${images}`);
  } finally {
    await source.end();
  }
});
