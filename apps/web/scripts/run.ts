/**
 * Runs a command-line script against the same bindings the Worker uses: the local D1 database and R2 bucket by default,
 * or the real ones with --remote (needs `wrangler login` and the database id in wrangler.jsonc).
 */
import fs from 'node:fs';
import path from 'node:path';
import { getPlatformProxy, unstable_readConfig } from 'wrangler';
import { setEnv, type Env } from '../src/server/env';

export const remote = process.argv.includes('--remote');
const root = path.resolve(__dirname, '..');

/**
 * The database and image bucket from wrangler.jsonc, without the rest (Workflows and Durable Objects need the real
 * Worker). With `onCloudflare` they point at the deployed ones instead of the copies on this computer.
 */
function configFor(onCloudflare: boolean): string {
  const cfg = unstable_readConfig({ config: path.join(root, 'wrangler.jsonc') });
  const file = path.join(root, '.wrangler', onCloudflare ? 'remote.json' : 'scripts.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const flag = onCloudflare ? { remote: true } : {};
  fs.writeFileSync(file, JSON.stringify({
    name: cfg.name, compatibility_date: cfg.compatibility_date, compatibility_flags: cfg.compatibility_flags,
    d1_databases: cfg.d1_databases.map((d) => ({
      binding: d.binding, database_name: d.database_name, database_id: d.database_id, ...flag,
      ...(onCloudflare ? {} : { preview_database_id: d.preview_database_id }),
    })),
    r2_buckets: cfg.r2_buckets.filter((b) => b.binding === 'MEDIA').map((b) => ({ binding: b.binding, bucket_name: b.bucket_name, ...flag })),
  }));
  return file;
}

export function run(main: () => Promise<unknown>): void {
  void (async () => {
    const proxy = await getPlatformProxy({
      configPath: configFor(remote),
      persist: { path: path.join(root, '.wrangler', 'state', 'v3') },
      envFiles: ['.dev.vars'].map((f) => path.join(root, f)).filter((f) => fs.existsSync(f)),
    });
    setEnv({ NODE_ENV: 'development', ...(proxy.env as object) } as unknown as Env);
    try {
      await main();
    } finally {
      await proxy.dispose();
    }
  })().catch((e) => { console.error(e.stack ?? e.message); process.exit(1); });
}
