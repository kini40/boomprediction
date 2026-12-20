import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { authenticate as guard } from '../auth';
import { iso, queryOne, run } from '../db';
import { noContent, type Router } from '../http';
import { unauthorized } from '../lib/errors';
import { getSubscription } from '../lib/subscription';
import { userDTO, type UserRow } from '../services/users';
import { stopRenewal } from '../services/paystack';

const patchBody = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    notificationsEnabled: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

const deleteBody = z.object({ password: z.string().min(1).max(72) });

async function fullUser(id: string) {
  const u = await queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [id]);
  return userDTO(u!, await getSubscription(id));
}

export default function meRoutes(r: Router) {
  r.get('/me', async ({ auth }) => ({ user: await fullUser(auth.id) }), { guard });

  r.patch('/me', async ({ auth, body }) => {
    const b = patchBody.parse(body);
    await run(
      `UPDATE users SET name = COALESCE(?, name),
         notifications_enabled = COALESCE(?, notifications_enabled), updated_at = ?
       WHERE id = ?`,
      [b.name ?? null, b.notificationsEnabled ?? null, iso(), auth.id],
    );
    return { user: await fullUser(auth.id) };
  }, { guard });

  // "Delete all data": removes the account and everything that cascades from it.
  r.delete('/me', async ({ auth, body }) => {
    const { password } = deleteBody.parse(body);
    const row = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [auth.id]);
    if (!row || !(await bcrypt.compare(password, row.password_hash))) {
      throw unauthorized('Incorrect password', 'INVALID_CREDENTIALS');
    }
    // A deleted account must not go on being charged.
    await stopRenewal(auth.id);
    await run('DELETE FROM users WHERE id = ?', [auth.id]);
    return noContent();
  }, { guard });
}
