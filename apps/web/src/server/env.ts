/**
 * The Worker's bindings and settings. Every entry point (the API route handler, the cron handler, tests and local
 * scripts) calls `setEnv` once before using anything else here; the rest of the server code only reads `env()` and `config`.
 */
import type { D1Database, R2Bucket, RateLimit, SendEmail, Workflow } from '@cloudflare/workers-types';
import { z } from 'zod';

export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  EMAIL?: SendEmail;
  SYNC_WORKFLOW?: Workflow<{ job: 'full' | 'retrain' }>;
  RATE_LIMIT_AUTH?: RateLimit;
  RATE_LIMIT_AI?: RateLimit;
  RATE_LIMIT_API?: RateLimit;
  [name: string]: unknown;
}

let current: Env | null = null;

export function setEnv(next: Env): void {
  current = next;
}

export function env(): Env {
  if (!current) throw new Error('Server environment is not set');
  return current;
}

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  JWT_SECRET: z.string().min(32).optional(),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().default(900),
  REFRESH_TOKEN_DAYS: z.coerce.number().default(30),
  BCRYPT_ROUNDS: z.coerce.number().min(4).max(14).default(12),
  ANTHROPIC_API_KEY: z.string().optional(),
  API_FOOTBALL_KEY: z.string().optional(),
  API_FOOTBALL_BASE_URL: z.string().default('https://v3.football.api-sports.io'),
  // The background jobs (cron triggers) do nothing when this is false.
  SYNC_ENABLED: bool.default(true),
  // Pull bookmaker odds for predicted matches (roughly 100-400 provider requests per refresh).
  ODDS_SYNC_ENABLED: bool.default(true),
  // The model is retrained once a day, after this UTC hour (late games in the Americas end ~03:00 UTC).
  RETRAIN_HOUR_UTC: z.coerce.number().min(0).max(23).default(3),
  // Every predicted match gets one tip (its best market). The tip must reach this calibrated confidence if any market does;
  // otherwise the most probable non-draw market is used.
  MIN_TIP_CONFIDENCE: z.coerce.number().min(40).max(90).default(55),
  // "Top picks" on the home page need at least this calibrated confidence.
  TOP_PICK_MIN_CONFIDENCE: z.coerce.number().min(50).max(95).default(65),
  AI_MODEL: z.string().default('claude-sonnet-5-5'),
  // Lets the assistant search the web. Billed per search by Anthropic and must be enabled for your account.
  AI_WEB_SEARCH: bool.default(false),
  // Daily AI requests (chat, reports, scanner, accumulator, risk): per Pro member, and site-wide.
  AI_DAILY_LIMIT_PRO: z.coerce.number().int().min(0).default(50),
  AI_DAILY_LIMIT_TOTAL: z.coerce.number().int().min(0).default(500),
  AI_MODEL_VERSION: z.string().default('premierpredictz-ensemble-1'),
  // Paystack billing for Pro. All three must be set, or no card payment is offered.
  PAYSTACK_SECRET_KEY: z.string().optional(),
  PAYSTACK_PLAN_MONTHLY: z.string().optional(),
  PAYSTACK_PLAN_YEARLY: z.string().optional(),
  MAIL_FROM: z.string().default('no-reply@premierpredictz.local'),
  // The public address, with no trailing slash. Links in emails are built from this, never from the request.
  SITE_URL: z.string().default('https://premierpredictz.app').transform((s) => s.replace(/\/$/, '')),
  DEV_EXPOSE_OTP: bool.default(false),
});

const DEV_SECRET = 'dev-only-insecure-secret-change-me-0123456789';

function parse(source: Env) {
  // Empty strings (an unfilled line in .dev.vars) count as not set.
  const set = Object.fromEntries(Object.entries(source).filter(([, v]) => typeof v === 'string' && v !== ''));
  const parsed = schema.parse(set);
  const isProd = parsed.NODE_ENV === 'production';
  if (isProd && !parsed.JWT_SECRET) throw new Error('JWT_SECRET (>= 32 chars) is required in production');
  return { ...parsed, JWT_SECRET: parsed.JWT_SECRET ?? DEV_SECRET, isProd };
}
export type Config = ReturnType<typeof parse>;

const parsedFor = new WeakMap<Env, Config>();
function load(): Config {
  const source = env();
  let value = parsedFor.get(source);
  if (!value) parsedFor.set(source, (value = parse(source)));
  return value;
}

/** Read-only view of the settings in the current environment. */
export const config: Config = new Proxy({} as Config, { get: (_t, key) => load()[key as keyof Config] });
