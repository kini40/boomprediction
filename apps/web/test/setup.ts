/** Gives every test file its own empty database, built from the real migrations. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { setEnv, type Env } from '../src/server/env';

const root = path.resolve(import.meta.dirname, '..');
let dispose: (() => Promise<void>) | undefined;

beforeAll(async () => {
  const proxy = await getPlatformProxy({ configPath: path.join(root, 'test/wrangler.test.jsonc'), persist: false, envFiles: [] });
  dispose = proxy.dispose;
  const db = proxy.env.DB as Env['DB'];
  const dir = path.join(root, 'migrations');
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const statements = fs.readFileSync(path.join(dir, file), 'utf8')
      .replace(/^\s*--.*$/gm, '').split(/;\s*$/m).map((s) => s.trim()).filter(Boolean);
    await db.batch(statements.map((s) => db.prepare(s)));
  }
  setEnv({
    ...(proxy.env as object),
    NODE_ENV: 'test',
    JWT_SECRET: 'test-secret-test-secret-test-secret-0123456789',
    BCRYPT_ROUNDS: '4',
    DEV_EXPOSE_OTP: 'true',
    // No provider keys: tests never spend money or touch the network, and replies are deterministic.
  } as unknown as Env);
}, 60_000);

afterAll(async () => { await dispose?.(); });
