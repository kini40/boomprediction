import crypto from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { env, setEnv } from '../src/server/env';
import { bearer, makeApp, register, registerAdmin, sql, type App } from './helpers';

const KEY = 'sk_test_unit';
const MONTHLY = 'PLN_monthly';
const YEARLY = 'PLN_yearly';

// A stand-in for Paystack: records what was asked of it and answers from these.
let calls: { path: string; body?: any }[] = [];
let plan = { amount: 1_000_000, currency: 'NGN', interval: 'monthly' };
let charges: Record<string, unknown> = {};
let subscriptions: unknown[] = [];
let down = false;

async function fakePaystack(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input));
  expect(url.origin).toBe('https://api.paystack.co');
  expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${KEY}`);
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  calls.push({ path: url.pathname, body });
  if (down) return Response.json({ status: false, message: 'down' }, { status: 500 });
  const ok = (data: unknown) => Response.json({ status: true, data });
  if (url.pathname.startsWith('/plan/')) return ok(plan);
  if (url.pathname === '/transaction/initialize') return ok({ authorization_url: 'https://checkout.paystack.com/abc' });
  if (url.pathname.startsWith('/transaction/verify/')) return ok(charges[url.pathname.split('/').pop()!] ?? { status: 'abandoned' });
  if (url.pathname === '/subscription') return ok(subscriptions);
  if (url.pathname === '/subscription/disable') return ok(null);
  return Response.json({ status: false }, { status: 404 });
}

let app: App;
let customer = 100;

beforeAll(async () => {
  setEnv({ ...env(), PAYSTACK_SECRET_KEY: KEY, PAYSTACK_PLAN_MONTHLY: MONTHLY, PAYSTACK_PLAN_YEARLY: YEARLY });
  vi.stubGlobal('fetch', fakePaystack);
  app = await makeApp();
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  calls = []; down = false; charges = {}; subscriptions = [];
  plan = { amount: 1_000_000, currency: 'NGN', interval: 'monthly' };
});

const charge = (userId: string | null, over: Record<string, unknown> = {}) => ({
  reference: crypto.randomUUID(), status: 'success', amount: 1_000_000, currency: 'NGN', paid_at: new Date().toISOString(),
  plan: { plan_code: MONTHLY }, metadata: userId ? { userId } : null, customer: { id: ++customer }, ...over,
});

function webhook(event: string, data: unknown, key = KEY) {
  const payload = Buffer.from(JSON.stringify({ event, data }));
  const signature = crypto.createHmac('sha512', key).update(payload).digest('hex');
  return app.inject({ method: 'POST', url: '/api/v1/billing/paystack/webhook', payload, headers: { 'x-paystack-signature': signature } });
}

const subscriptionOf = async (token: string) =>
  (await app.inject({ method: 'GET', url: '/api/v1/subscription', headers: bearer(token) })).json();

const live = (over: Record<string, unknown> = {}) => ({ status: 'active', subscription_code: 'SUB_1', email_token: 'tok', plan: { plan_code: MONTHLY }, ...over });

describe('checkout', () => {
  it('sends the buyer to Paystack for the plan they picked', async () => {
    const u = await register(app);
    const res = await app.inject({ method: 'POST', url: '/api/v1/subscription/checkout', headers: bearer(u.accessToken), payload: { interval: 'monthly' } });
    expect(res.json()).toEqual({ url: 'https://checkout.paystack.com/abc' });
    expect(calls.at(-1)!.body).toMatchObject({
      email: u.email, plan: MONTHLY, currency: 'NGN', amount: 1_000_000, channels: ['card'],
      callback_url: 'http://test.local/plans', metadata: { userId: u.user.id },
    });
  });

  it('refuses when the Paystack plan charges something other than the price shown', async () => {
    const u = await register(app);
    plan = { amount: 300_000, currency: 'NGN', interval: 'monthly' };
    const res = await app.inject({ method: 'POST', url: '/api/v1/subscription/checkout', headers: bearer(u.accessToken), payload: { interval: 'monthly' } });
    expect(res.statusCode).toBe(503);
    expect(calls.map((c) => c.path)).not.toContain('/transaction/initialize');
  });
});

describe('a test key on the live site', () => {
  it('offers no card payment', async () => {
    const before = env();
    setEnv({ ...before, NODE_ENV: 'production' });
    try {
      expect((await app.inject({ method: 'GET', url: '/api/v1/plans' })).json().billing).toBe(false);
    } finally {
      setEnv(before);
    }
  });
});

describe('webhook', () => {
  it('rejects a call not signed with our key', async () => {
    const u = await register(app);
    expect((await webhook('charge.success', charge(u.user.id), 'sk_test_other')).statusCode).toBe(400);
    expect((await subscriptionOf(u.accessToken)).isPro).toBe(false);
  });

  it('gives Pro for a month, once however often it is repeated', async () => {
    const u = await register(app);
    const c = charge(u.user.id, { paid_at: '2099-01-31T10:00:00.000Z' });
    await webhook('charge.success', c);
    await webhook('charge.success', c);
    const s = await subscriptionOf(u.accessToken);
    expect(s).toMatchObject({ isPro: true, subscription: { source: 'payment', planInterval: 'monthly', currentPeriodEnd: '2099-02-28T10:00:00.000Z' } });
    expect((await sql('SELECT reference FROM payments WHERE user_id = $1', [u.user.id])).rows).toHaveLength(1);
  });

  it('extends on renewal, matched by the Paystack customer', async () => {
    const u = await register(app);
    const first = charge(u.user.id, { paid_at: '2099-03-05T10:00:00.000Z' });
    await webhook('charge.success', first);
    await webhook('charge.success', charge(null, { paid_at: '2099-04-05T00:00:00.000Z', customer: first.customer }));
    expect((await subscriptionOf(u.accessToken)).subscription.currentPeriodEnd).toBe('2099-05-05T00:00:00.000Z');
  });

  it('ignores charges for another product on the same Paystack business', async () => {
    const u = await register(app);
    await webhook('charge.success', charge(u.user.id, { plan: { plan_code: 'PLN_other_product' } }));
    await webhook('charge.success', charge(u.user.id, { plan: null }));
    expect((await subscriptionOf(u.accessToken)).isPro).toBe(false);
  });

  it('marks a plan cancelled on Paystack’s side as not renewing', async () => {
    const u = await register(app);
    const c = charge(u.user.id);
    await webhook('charge.success', c);
    subscriptions = [live({ status: 'non-renewing' })];
    await webhook('subscription.not_renew', { customer: c.customer });
    expect(await subscriptionOf(u.accessToken)).toMatchObject({ isPro: true, subscription: { cancelAtPeriodEnd: true } });
  });
});

describe('bank transfer', () => {
  const transfer = (userId: string, over: Record<string, unknown> = {}) =>
    charge(userId, { plan: {}, metadata: { userId, purpose: 'pro_once', interval: 'monthly' }, paid_at: '2099-03-05T10:00:00.000Z', ...over });
  const checkout = (token: string, method: string) =>
    app.inject({ method: 'POST', url: '/api/v1/subscription/checkout', headers: bearer(token), payload: { interval: 'monthly', method } });

  it('asks Paystack for a one-off transfer, with no plan', async () => {
    const u = await register(app);
    expect((await checkout(u.accessToken, 'transfer')).statusCode).toBe(200);
    const sent = calls.at(-1)!.body;
    expect(sent).toMatchObject({ amount: 1_000_000, currency: 'NGN', channels: ['bank_transfer', 'ussd', 'bank', 'qr'], metadata: { userId: u.user.id, purpose: 'pro_once', interval: 'monthly' } });
    expect(sent).not.toHaveProperty('plan');
  });

  it('buys one period, counted once, and more payments add to it', async () => {
    const u = await register(app);
    const first = transfer(u.user.id);
    await webhook('charge.success', first);
    await webhook('charge.success', first);
    expect(await subscriptionOf(u.accessToken)).toMatchObject({ isPro: true, subscription: { oneTime: true, currentPeriodEnd: '2099-04-05T10:00:00.000Z' } });
    expect((await checkout(u.accessToken, 'transfer')).statusCode).toBe(200);
    await webhook('charge.success', transfer(u.user.id));
    expect((await subscriptionOf(u.accessToken)).subscription.currentPeriodEnd).toBe('2099-05-05T10:00:00.000Z');
  });

  it('gives nothing for less than the price', async () => {
    const u = await register(app);
    await webhook('charge.success', transfer(u.user.id, { amount: 999_999 }));
    await webhook('charge.success', transfer(u.user.id, { currency: 'USD' }));
    await webhook('charge.success', transfer(u.user.id, { metadata: { userId: u.user.id, purpose: 'pro_once', interval: 'yearly' } }));
    expect((await subscriptionOf(u.accessToken)).isPro).toBe(false);
  });

  it('has nothing to cancel, and leaves Paystack alone when the account is deleted', async () => {
    const u = await register(app);
    await webhook('charge.success', transfer(u.user.id));
    expect((await app.inject({ method: 'POST', url: '/api/v1/subscription/cancel', headers: bearer(u.accessToken), payload: {} })).statusCode).toBe(409);
    down = true;
    expect((await app.inject({ method: 'DELETE', url: '/api/v1/me', headers: bearer(u.accessToken), payload: { password: u.password } })).statusCode).toBe(204);
  });

  it('is not offered on top of a renewing card plan', async () => {
    const u = await register(app);
    await webhook('charge.success', charge(u.user.id));
    expect((await checkout(u.accessToken, 'transfer')).statusCode).toBe(409);
  });
});

describe('coming back from checkout', () => {
  it('unlocks Pro for the buyer only', async () => {
    const buyer = await register(app);
    const other = await register(app);
    charges.ref_123456 = charge(buyer.user.id, { reference: 'ref_123456' });
    const url = '/api/v1/subscription/verify?reference=ref_123456';
    expect((await app.inject({ method: 'GET', url, headers: bearer(other.accessToken) })).statusCode).toBe(404);
    const verified = (await app.inject({ method: 'GET', url, headers: bearer(buyer.accessToken) })).json();
    expect(verified.isPro).toBe(true);
    expect(verified.payment).toEqual({ value: charge(buyer.user.id).amount / 100, currency: 'NGN' });
    expect((await subscriptionOf(other.accessToken)).isPro).toBe(false);
  });
});

describe('stopping renewal', () => {
  async function paid() {
    const u = await register(app);
    await webhook('charge.success', charge(u.user.id));
    subscriptions = [live(), live({ subscription_code: 'SUB_other', plan: { plan_code: 'PLN_other_product' } })];
    return u;
  }
  const disabled = () => calls.filter((c) => c.path === '/subscription/disable').map((c) => c.body.code);
  const cancel = (token: string) => app.inject({ method: 'POST', url: '/api/v1/subscription/cancel', headers: bearer(token), payload: {} });

  it('cancels at Paystack, only our subscription', async () => {
    const u = await paid();
    expect((await cancel(u.accessToken)).json().subscription.cancelAtPeriodEnd).toBe(true);
    expect(disabled()).toEqual(['SUB_1']);
  });

  it('does not claim to have cancelled when Paystack cannot be reached', async () => {
    const u = await paid();
    down = true;
    expect((await cancel(u.accessToken)).statusCode).toBe(502);
    expect((await subscriptionOf(u.accessToken)).subscription.cancelAtPeriodEnd).toBe(false);
  });

  it('stops charging before an account is deleted', async () => {
    const u = await paid();
    const remove = () => app.inject({ method: 'DELETE', url: '/api/v1/me', headers: bearer(u.accessToken), payload: { password: u.password } });
    down = true;
    expect((await remove()).statusCode).toBe(502);
    down = false;
    expect((await remove()).statusCode).toBe(204);
    expect(disabled()).toEqual(['SUB_1']);
  });

  it('stops charging when an admin removes Pro', async () => {
    const admin = await registerAdmin(app);
    const u = await paid();
    await app.inject({ method: 'DELETE', url: `/api/v1/admin/users/${u.user.id}/pro`, headers: bearer(admin.accessToken) });
    expect(disabled()).toEqual(['SUB_1']);
    expect((await subscriptionOf(u.accessToken)).isPro).toBe(false);
  });
});
