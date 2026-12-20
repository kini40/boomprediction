/**
 * Paystack billing for Pro. It is off until PAYSTACK_SECRET_KEY and both plan codes are set. A payment only counts for a
 * plan code of ours, so other products on the same Paystack business are ignored.
 * The live site also stays off with a test key: anyone can "pay" in test mode with Paystack's published test card.
 * A card subscribes to a plan and renews. A bank transfer cannot be charged again, so it buys one period.
 */
import crypto from 'node:crypto';
import { batch, iso, queryOne } from '../db';
import { config } from '../env';
import { AppError } from '../lib/errors';
import { getSubscription, isActive, PLANS } from '../lib/subscription';

const API = 'https://api.paystack.co';
type Interval = keyof typeof PLANS;

export function billingEnabled(): boolean {
  if (config.isProd && config.PAYSTACK_SECRET_KEY?.startsWith('sk_test_')) return false;
  return !!(config.PAYSTACK_SECRET_KEY && config.PAYSTACK_PLAN_MONTHLY && config.PAYSTACK_PLAN_YEARLY);
}

const planCode = (interval: Interval) => (interval === 'monthly' ? config.PAYSTACK_PLAN_MONTHLY : config.PAYSTACK_PLAN_YEARLY)!;
const intervalOf = (code: unknown): Interval | null =>
  code && code === config.PAYSTACK_PLAN_MONTHLY ? 'monthly' : code && code === config.PAYSTACK_PLAN_YEARLY ? 'yearly' : null;

const unavailable = () => new AppError(502, 'BILLING_UNAVAILABLE', 'The payment service did not respond. Please try again.');

async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  let out: { status?: boolean; message?: string; data?: T };
  try {
    res = await fetch(`${API}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: `Bearer ${config.PAYSTACK_SECRET_KEY}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    out = await res.json();
  } catch (e) {
    console.error('paystack request failed', path.split('?')[0], e);
    throw unavailable();
  }
  if (!res.ok || !out.status) {
    console.error('paystack error', res.status, path.split('?')[0], out.message);
    throw unavailable();
  }
  return out.data as T;
}

/** Starts a card checkout that subscribes the user to the plan. Returns the Paystack page to send them to. */
export async function startCheckout(user: { id: string; email: string }, interval: Interval, callbackUrl: string): Promise<string> {
  const want = PLANS[interval];
  const code = planCode(interval);
  // Paystack charges what its plan says, so refuse if that differs from the price the Plans page shows.
  const plan = await call<{ amount: number; currency: string; interval: string }>(`/plan/${encodeURIComponent(code)}`);
  const paystackInterval = interval === 'monthly' ? 'monthly' : 'annually';
  if (plan.amount !== want.priceKobo || plan.currency !== want.currency || plan.interval !== paystackInterval) {
    console.error(`paystack ${interval} plan is ${plan.currency} ${plan.amount} ${plan.interval}; the site expects ${want.currency} ${want.priceKobo} ${paystackInterval}`);
    throw new AppError(503, 'BILLING_MISCONFIGURED', 'Payments are not set up correctly yet. Please try again later.');
  }
  const started = await call<{ authorization_url: string }>('/transaction/initialize', {
    email: user.email, amount: want.priceKobo, currency: want.currency, plan: code,
    channels: ['card'], callback_url: callbackUrl, metadata: { userId: user.id },
  });
  return started.authorization_url;
}

const ONCE = 'pro_once';

/** What a one-off payment can be paid with: Paystack shows only the ones enabled on the account. */
const ONCE_CHANNELS = ['bank_transfer', 'ussd', 'bank', 'qr'];

/** Starts a bank transfer for one period of Pro. Returns the Paystack page to send the user to. */
export async function startTransfer(user: { id: string; email: string }, interval: Interval, callbackUrl: string): Promise<string> {
  const want = PLANS[interval];
  const started = await call<{ authorization_url: string }>('/transaction/initialize', {
    email: user.email, amount: want.priceKobo, currency: want.currency,
    channels: ONCE_CHANNELS, callback_url: callbackUrl, metadata: { userId: user.id, purpose: ONCE, interval },
  });
  return started.authorization_url;
}

/** A charge as Paystack reports it, from a webhook or a verification. */
export interface Charge {
  reference?: string;
  status?: string;
  amount?: number;
  currency?: string;
  paid_at?: string;
  paidAt?: string;
  plan?: string | { plan_code?: string } | null;
  plan_object?: { plan_code?: string } | null;
  metadata?: { userId?: string; purpose?: string; interval?: string } | string | null;
  customer?: { id?: number };
}

export const getCharge = (reference: string) => call<Charge>(`/transaction/verify/${encodeURIComponent(reference)}`);

export const chargeOwner = (c: Charge): string | null => (typeof c.metadata === 'object' && c.metadata?.userId) || null;

function addInterval(from: Date, interval: Interval): Date {
  const months = interval === 'monthly' ? 1 : 12;
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + months);
  // 31 January plus a month is the end of February, not early March.
  if (to.getUTCDate() !== from.getUTCDate()) to.setUTCDate(0);
  return to;
}

const planOf = (c: Charge) => (typeof c.plan === 'string' ? c.plan : c.plan?.plan_code ?? c.plan_object?.plan_code);

/** The period a one-off payment bought, if the charge is one of ours and covers the price. */
function boughtOnce(c: Charge): Interval | null {
  const m = typeof c.metadata === 'object' ? c.metadata : null;
  if (planOf(c) || m?.purpose !== ONCE || (m.interval !== 'monthly' && m.interval !== 'yearly')) return null;
  const want = PLANS[m.interval];
  return c.currency === want.currency && (c.amount ?? 0) >= want.priceKobo ? m.interval : null;
}

const recordPayment = (c: Charge, userId: string, paidAt: Date): [string, unknown[]] => [
  `INSERT INTO payments (reference, user_id, amount, currency, paid_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (reference) DO NOTHING`,
  [c.reference, userId, c.amount ?? 0, c.currency ?? '', iso(paidAt)],
];

/** Adds one period to whatever time the user still has. */
async function addPeriod(c: Charge, userId: string, interval: Interval, paidAt: Date): Promise<void> {
  const sub = await getSubscription(userId);
  const running = isActive(sub) ? sub!.current_period_end : null;
  const from = running && running > iso(paidAt) ? new Date(running) : paidAt;
  const now = iso();
  await batch([
    // Skipped if this payment has been counted meanwhile (the webhook and the return from checkout can arrive together).
    [`INSERT INTO subscriptions (user_id, plan_interval, status, source, current_period_end, one_time)
      SELECT ?1, ?2, 'active', 'payment', ?3, 1 WHERE NOT EXISTS (SELECT 1 FROM payments WHERE reference = ?5)
      ON CONFLICT (user_id) DO UPDATE SET plan_interval = excluded.plan_interval, status = 'active', source = 'payment',
        current_period_end = excluded.current_period_end, one_time = 1, cancel_at_period_end = 0,
        updated_at = ?4`,
      [userId, interval, iso(addInterval(from, interval)), now, c.reference]],
    recordPayment(c, userId, paidAt),
  ]);
}

/**
 * Gives Pro for a successful charge on one of our plans, or for a one-off transfer. Safe to call more than once for the same charge (the return from
 * checkout and the webhook both do). Returns false when the charge is not one that counts.
 */
export async function applyCharge(c: Charge): Promise<boolean> {
  const once = boughtOnce(c);
  const interval = once ?? intervalOf(planOf(c));
  if (c.status !== 'success' || !interval || !c.reference || (!once && !c.customer?.id)) return false;

  // The first payment names the user; renewals are matched by the Paystack customer.
  const named = chargeOwner(c);
  const user = named
    ? await queryOne<{ id: string }>('SELECT id FROM users WHERE id = ?', [named])
    : await queryOne<{ id: string }>('SELECT user_id AS id FROM billing WHERE customer_id = ?', [c.customer?.id]);
  if (!user) {
    console.error('paystack charge with no matching user', c.reference);
    return false;
  }
  if (await queryOne('SELECT 1 AS n FROM payments WHERE reference = ?', [c.reference])) return true;

  const paidAt = new Date(c.paid_at ?? c.paidAt ?? Date.now());
  if (once) {
    await addPeriod(c, user.id, once, paidAt);
    return true;
  }
  const end = iso(addInterval(paidAt, interval));
  const now = iso();
  await batch([
    [`INSERT INTO billing (user_id, customer_id, updated_at) VALUES (?1, ?2, ?3)
      ON CONFLICT (user_id) DO UPDATE SET customer_id = excluded.customer_id, updated_at = excluded.updated_at`,
      [user.id, c.customer!.id, now]],
    [`INSERT INTO subscriptions (user_id, plan_interval, status, source, current_period_end)
      VALUES (?1, ?2, 'active', 'payment', ?3)
      ON CONFLICT (user_id) DO UPDATE SET plan_interval = excluded.plan_interval, status = 'active', source = 'payment',
        current_period_end = max(excluded.current_period_end,
          CASE WHEN subscriptions.source = 'payment' THEN coalesce(subscriptions.current_period_end, '') ELSE '' END),
        cancel_at_period_end = 0, one_time = 0, updated_at = ?4`,
      [user.id, interval, end, now]],
    recordPayment(c, user.id, paidAt),
  ]);
  return true;
}

interface PaystackSubscription {
  status: string;
  subscription_code: string;
  email_token: string;
  plan?: { plan_code?: string };
}

/** The user's subscriptions to our plans, as Paystack has them. */
async function subscriptionsOf(customerId: number): Promise<PaystackSubscription[]> {
  const all = await call<PaystackSubscription[]>(`/subscription?customer=${customerId}&perPage=50`);
  return all.filter((s) => intervalOf(s.plan?.plan_code));
}

const RENEWING = ['active', 'attention'];

/**
 * Stops Paystack renewing the user's plan. Returns false when Paystack has no subscription of ours for them; throws if it
 * could not be reached, so nothing is reported as cancelled while the card is still being charged.
 */
export async function stopRenewal(userId: string): Promise<boolean> {
  const row = await queryOne<{ customer_id: number }>('SELECT customer_id FROM billing WHERE user_id = ?', [userId]);
  if (!row) return false;
  if (!billingEnabled()) throw new AppError(503, 'BILLING_UNAVAILABLE', 'Payments are switched off at the moment. Please contact us to cancel.');
  const subs = await subscriptionsOf(row.customer_id);
  for (const s of subs.filter((x) => RENEWING.includes(x.status))) {
    await call('/subscription/disable', { code: s.subscription_code, token: s.email_token });
  }
  return subs.length > 0;
}

export function validSignature(rawBody: string, signature: string | null): boolean {
  if (!config.PAYSTACK_SECRET_KEY || !signature) return false;
  const expected = Buffer.from(crypto.createHmac('sha512', config.PAYSTACK_SECRET_KEY).update(rawBody).digest('hex'));
  const given = Buffer.from(signature);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

export async function handleEvent(event: { event?: string; data?: Charge }): Promise<void> {
  const data = event.data ?? {};
  if (event.event === 'charge.success') {
    await applyCharge(data);
    return;
  }
  // Cancelled on Paystack's side (their subscription page, or by us). Access runs on to the end of the paid period.
  if (event.event === 'subscription.not_renew' || event.event === 'subscription.disable') {
    if (!data.customer?.id) return;
    const row = await queryOne<{ user_id: string }>('SELECT user_id FROM billing WHERE customer_id = ?', [data.customer.id]);
    if (!row || (await subscriptionsOf(data.customer.id)).some((s) => RENEWING.includes(s.status))) return;
    await batch([[`UPDATE subscriptions SET cancel_at_period_end = 1, updated_at = ? WHERE user_id = ? AND source = 'payment'`, [iso(), row.user_id]]]);
  }
}
