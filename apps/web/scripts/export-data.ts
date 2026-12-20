/**
 * Writes the local database's rows to .wrangler/data.sql, ready to load into the (empty, migrated) database on Cloudflare:
 *   npm run db:export -w @premierpredictz/web
 *   npx wrangler d1 execute premierpredictz --remote --file .wrangler/data.sql
 * The file holds users' email addresses and password hashes: delete it after the import.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const file = path.join(root, '.wrangler', 'data.sql');
execSync(`npx wrangler d1 export premierpredictz --local --no-schema --output "${file}"`, { cwd: root, stdio: 'inherit' });
// The target has its own record of applied migrations, and works out id counters from the rows.
const lines = fs.readFileSync(file, 'utf8').split('\n').filter((l) => !/^INSERT INTO "(d1_migrations|sqlite_sequence)"/.test(l));
fs.writeFileSync(file, lines.join('\n'));
console.log(`Wrote ${file} (${Math.round(fs.statSync(file).size / 1048576)} MB)`);
