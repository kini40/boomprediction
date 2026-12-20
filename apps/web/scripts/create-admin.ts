import bcrypt from 'bcryptjs';
/** ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:create -w @premierpredictz/web [-- --remote] */
import { config } from '../src/server/env';
import { run as execute } from '../src/server/db';
import { run } from './run';

const email = process.env.ADMIN_EMAIL?.toLowerCase();
const password = process.env.ADMIN_PASSWORD;
const name = process.env.ADMIN_NAME ?? 'Admin';
if (!email || !password || password.length < 8) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (min 8 chars) in the environment.');
  process.exit(1);
}
run(async () => {
  const hash = await bcrypt.hash(password, config.BCRYPT_ROUNDS);
  await execute(
    `INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')
     ON CONFLICT ((lower(email))) DO UPDATE SET role = 'admin', password_hash = excluded.password_hash`,
    [name, email, hash],
  );
  console.log(`Admin ready: ${email}`);
});
