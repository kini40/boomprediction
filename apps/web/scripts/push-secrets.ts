/**
 * Sets the deployed Worker's secrets: the provider keys from .dev.vars, and a new sign-in secret if it has none yet.
 *   npm run secrets:push              (add -- --dry-run to only see which names would be set)
 * Values go straight to Cloudflare; only the names are printed.
 */
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const wrangler = (args: string, input?: string) =>
  execSync(`npx wrangler ${args}`, { cwd: root, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] });

const local = Object.fromEntries(fs.readFileSync(path.join(root, '.dev.vars'), 'utf8').split(/\r?\n/)
  .filter((l) => /^[A-Z_]+=/.test(l))
  .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^(["'])(.*)\1$/, '$2')]));

const secrets: Record<string, string> = {};
for (const name of ['API_FOOTBALL_KEY', 'ANTHROPIC_API_KEY']) if (local[name]) secrets[name] = local[name];

// A new sign-in secret would sign everyone out, so an existing one is kept.
const existing: string[] = JSON.parse(wrangler('secret list --format json')).map((s: { name: string }) => s.name);
if (!existing.includes('JWT_SECRET')) secrets.JWT_SECRET = crypto.randomBytes(48).toString('base64url');

const names = Object.keys(secrets);
if (process.argv.includes('--dry-run')) console.log(`Would set: ${names.join(', ')}`);
else if (names.length) {
  wrangler('secret bulk', JSON.stringify(secrets));
  console.log(`Set on the Worker: ${names.join(', ')}`);
} else console.log('Nothing to set.');
