import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from '../env';
import { signAccessToken } from '../auth';
import { ago, ahead, DAY, iso, isUniqueViolation, query, queryOne, run } from '../db';
import { json, noContent, type Router } from '../http';
import { badRequest, conflict, unauthorized } from '../lib/errors';
import { randomOtp, randomToken, safeEqual, sha256 } from '../lib/tokens';
import { getSubscription } from '../lib/subscription';
import { passwordChangedMail, passwordResetMail, signInCodeMail } from '../lib/emailTemplates';
import { sendMail, sendMailQuietly } from '../lib/mailer';
import { userDTO, type UserRow } from '../services/users';

const email = z.email().max(254).transform((s) => s.toLowerCase());

const registerBody = z.object({
  name: z.string().trim().min(2).max(80),
  email,
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
});
const loginBody = z.object({ email, password: z.string().min(1).max(72) });
const refreshBody = z.object({ refreshToken: z.string().min(20).max(200) });
const otpRequestBody = z.object({ email });
const forgotBody = z.object({ email });
const resetBody = z.object({ token: z.string().min(20).max(200), password: z.string().min(8, 'Password must be at least 8 characters').max(72) });
const otpVerifyBody = z.object({ email, code: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code') });

const OTP_TTL_MIN = 10;
const OTP_MAX_ATTEMPTS = 5;
const RESET_TTL_MIN = 60;
const strict = { limit: 'auth' as const };
const badCode = () => badRequest('That code is invalid or has expired', 'INVALID_OTP');
const badSession = (message = 'Session expired, please log in again') => unauthorized(message, 'INVALID_REFRESH_TOKEN');

let dummyHash: string | null = null;

async function issueTokens(user: UserRow, userAgent: string | null) {
  const accessToken = await signAccessToken(user);
  const refreshToken = randomToken();
  await run(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent) VALUES (?, ?, ?, ?)',
    [user.id, sha256(refreshToken), ahead(config.REFRESH_TOKEN_DAYS * DAY), userAgent?.slice(0, 200) ?? null],
  );
  return {
    user: userDTO(user, await getSubscription(user.id)),
    accessToken,
    refreshToken,
    expiresIn: config.ACCESS_TOKEN_TTL_SECONDS,
  };
}

export default function authRoutes(r: Router) {
  r.post('/auth/register', async ({ req, body: input }) => {
    const body = registerBody.parse(input);
    const hash = await bcrypt.hash(body.password, config.BCRYPT_ROUNDS);
    let user: UserRow | null;
    try {
      user = await queryOne<UserRow>(
        'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?) RETURNING *',
        [body.name, body.email, hash],
      );
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict('An account with this email already exists', 'EMAIL_TAKEN');
      throw e;
    }
    return json(await issueTokens(user!, req.headers.get('user-agent')), 201);
  }, strict);

  r.post('/auth/login', async ({ req, body: input }) => {
    const body = loginBody.parse(input);
    const row = await queryOne<UserRow & { password_hash: string }>('SELECT * FROM users WHERE lower(email) = ?', [body.email]);
    dummyHash ??= await bcrypt.hash('premierpredictz-timing-equalizer', config.BCRYPT_ROUNDS);
    const ok = await bcrypt.compare(body.password, row?.password_hash ?? dummyHash);
    if (!row || !ok) throw unauthorized('Incorrect email or password', 'INVALID_CREDENTIALS');
    await run('UPDATE users SET last_login_at = ? WHERE id = ?', [iso(), row.id]);
    return issueTokens(row, req.headers.get('user-agent'));
  }, strict);

  r.post('/auth/refresh', async ({ req, body: input }) => {
    const { refreshToken } = refreshBody.parse(input);
    const hash = sha256(refreshToken);
    const now = iso();
    // Claiming the token in one statement means two requests can never both rotate it.
    const claimed = await queryOne<{ user_id: string }>(
      `UPDATE refresh_tokens SET revoked_at = ?1 WHERE token_hash = ?2 AND revoked_at IS NULL AND expires_at >= ?1
       RETURNING user_id`, [now, hash]);
    if (!claimed) {
      const tok = await queryOne<{ user_id: string; revoked_at: string | null }>(
        'SELECT user_id, revoked_at FROM refresh_tokens WHERE token_hash = ?', [hash]);
      // A rotated-out token was presented again: assume theft, kill every session of that user.
      if (tok?.revoked_at) {
        await run('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [now, tok.user_id]);
      }
      throw badSession();
    }
    const user = await queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [claimed.user_id]);
    if (!user) throw badSession('Account no longer exists');
    return issueTokens(user, req.headers.get('user-agent'));
  }, strict);

  r.post('/auth/logout', async ({ body: input }) => {
    const body = refreshBody.safeParse(input);
    if (body.success) {
      await run('UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL',
        [iso(), sha256(body.data.refreshToken)]);
    }
    return noContent();
  });

  // ---- forgotten password: an emailed one-time link to choose a new one ----
  r.post('/auth/password/forgot', async ({ body: input }) => {
    const { email: addr } = forgotBody.parse(input);
    const user = await queryOne<UserRow>('SELECT * FROM users WHERE lower(email) = ?', [addr]);
    // Same answer whether or not the account exists, so this can't be used to find out who has one.
    const out: { sent: true; devToken?: string } = { sent: true };
    if (user) {
      const recent = await queryOne<{ n: number }>(
        'SELECT count(*) AS n FROM password_resets WHERE user_id = ? AND created_at > ?', [user.id, ago(15 * 60_000)]);
      if ((recent?.n ?? 0) < 3) {
        const token = randomToken();
        await run('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
          [user.id, sha256(token), ahead(RESET_TTL_MIN * 60_000)]);
        await sendMail(addr, passwordResetMail(user.name, `${config.SITE_URL}/auth?reset=${token}`, RESET_TTL_MIN));
        if (!config.isProd && config.DEV_EXPOSE_OTP) out.devToken = token;
      }
    }
    return json(out, 202);
  }, strict);

  r.post('/auth/password/reset', async ({ body: input }) => {
    const { token, password } = resetBody.parse(input);
    // Using the link and checking it happen in one statement, so it works once even if two requests race.
    const used = await queryOne<{ user_id: string }>(
      'UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING user_id',
      [iso(), sha256(token), iso()]);
    if (!used) throw badRequest('This reset link is invalid or has expired. Ask for a new one.', 'INVALID_RESET_TOKEN');
    const hash = await bcrypt.hash(password, config.BCRYPT_ROUNDS);
    await run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, used.user_id]);
    // Whoever had the old password loses their sessions, and any other unused links stop working.
    await run('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [iso(), used.user_id]);
    await run('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL', [iso(), used.user_id]);
    const user = await queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [used.user_id]);
    if (user) await sendMailQuietly(user.email, passwordChangedMail(user.name));
    return noContent();
  }, strict);

  // ---- passwordless sign-in with a 4-digit emailed code ----
  r.post('/auth/otp/request', async ({ body: input }) => {
    const { email: addr } = otpRequestBody.parse(input);
    const user = await queryOne<UserRow>('SELECT * FROM users WHERE lower(email) = ?', [addr]);
    // Same response whether or not the account exists, to avoid account enumeration.
    const out: { sent: true; devCode?: string } = { sent: true };
    if (user) {
      const recent = await queryOne<{ n: number }>(
        'SELECT count(*) AS n FROM otp_codes WHERE email = ? AND created_at > ?', [addr, ago(15 * 60_000)]);
      if ((recent?.n ?? 0) < 3) {
        const code = randomOtp();
        await run('INSERT INTO otp_codes (email, code_hash, expires_at) VALUES (?, ?, ?)',
          [addr, sha256(`${addr}:${code}`), ahead(OTP_TTL_MIN * 60_000)]);
        await sendMail(addr, signInCodeMail(code, OTP_TTL_MIN));
        if (!config.isProd && config.DEV_EXPOSE_OTP) out.devCode = code;
      }
    }
    return json(out, 202);
  }, strict);

  r.post('/auth/otp/verify', async ({ req, body: input }) => {
    const { email: addr, code } = otpVerifyBody.parse(input);
    // Counting the attempt and reading the code happen in one statement, so parallel guesses can't skip the limit.
    const row = await queryOne<{ id: string; code_hash: string }>(
      `UPDATE otp_codes SET attempts = attempts + 1
        WHERE id = (SELECT id FROM otp_codes WHERE email = ?1 AND consumed_at IS NULL AND expires_at > ?2
                     ORDER BY created_at DESC, rowid DESC LIMIT 1)
          AND attempts < ?3
        RETURNING id, code_hash`, [addr, iso(), OTP_MAX_ATTEMPTS]);
    if (!row || !safeEqual(row.code_hash, sha256(`${addr}:${code}`))) throw badCode();
    const consumed = await query<{ id: string }>(
      'UPDATE otp_codes SET consumed_at = ? WHERE email = ? AND consumed_at IS NULL RETURNING id', [iso(), addr]);
    if (!consumed.some((c) => c.id === row.id)) throw badCode(); // another request used it first
    const user = await queryOne<UserRow>('SELECT * FROM users WHERE lower(email) = ?', [addr]);
    if (!user) throw badCode();
    await run('UPDATE users SET last_login_at = ? WHERE id = ?', [iso(), user.id]);
    return issueTokens(user, req.headers.get('user-agent'));
  }, strict);
}
