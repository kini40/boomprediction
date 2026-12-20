import { z } from 'zod';
import { authenticate as guard } from '../auth';
import { iso, queryOne } from '../db';
import { config } from '../env';
import type { Router } from '../http';
import { badRequest, conflict, notFound } from '../lib/errors';
import { PRO_ONLY } from '../lib/entitlements';
import { PLANS, getSubscription, isActive, type SubscriptionRow } from '../lib/subscription';
import { applyCharge, billingEnabled, chargeOwner, getCharge, handleEvent, startCheckout, startTransfer, stopRenewal, validSignature } from '../services/paystack';
import { subscriptionDTO } from '../services/users';

const intervalBody = z.object({ interval: z.enum(['monthly', 'yearly']) });
const checkoutBody = intervalBody.extend({ method: z.enum(['card', 'transfer']).default('card') });
const verifyQuery = z.object({ reference: z.string().regex(/^[A-Za-z0-9._=-]{6,100}$/) });

export default function subscriptionRoutes(r: Router) {
  r.get('/plans', async () => ({
    plans: Object.values(PLANS),
    billing: billingEnabled(),
    features: Object.values(PRO_ONLY),
    aiDailyLimit: config.AI_DAILY_LIMIT_PRO,
  }));

  r.get('/subscription', async ({ auth }) => {
    const sub = await getSubscription(auth.id);
    return { isPro: isActive(sub), subscription: subscriptionDTO(sub) };
  }, { guard });

  r.post('/subscription/checkout', async ({ auth, body, req }) => {
    const { interval, method } = checkoutBody.parse(body);
    if (!billingEnabled()) throw conflict('Paid plans are not available yet', 'BILLING_OFF');
    const sub = await getSubscription(auth.id);
    // A transfer may add time to an earlier transfer, but not sit on top of a renewing card plan or an admin grant.
    const blocked = method === 'card' ? sub?.source === 'payment' : sub?.source === 'admin' || (sub?.source === 'payment' && !sub.one_time);
    if (isActive(sub) && blocked) throw conflict('You already have a paid plan', 'ALREADY_SUBSCRIBED');
    const u = await queryOne<{ email: string }>('SELECT email FROM users WHERE id = ?', [auth.id]);
    const start = method === 'card' ? startCheckout : startTransfer;
    return { url: await start({ id: auth.id, email: u!.email }, interval, `${new URL(req.url).origin}/plans`) };
  }, { guard, limit: 'auth' });

  // Called when the buyer comes back from Paystack, so Pro starts at once even if the webhook is late.
  r.get('/subscription/verify', async ({ auth, query }) => {
    const { reference } = verifyQuery.parse(query);
    if (!billingEnabled()) throw notFound('Payment not found');
    const charge = await getCharge(reference);
    if (chargeOwner(charge) !== auth.id) throw notFound('Payment not found');
    if (!(await applyCharge(charge))) throw conflict('That payment has not gone through', 'PAYMENT_NOT_CONFIRMED');
    const sub = await getSubscription(auth.id);
    // What Paystack says was charged, for the site's purchase measurement. It reports the amount in kobo.
    const payment = { value: (charge.amount ?? 0) / 100, currency: charge.currency ?? PLANS.monthly.currency };
    return { isPro: isActive(sub), subscription: subscriptionDTO(sub), payment };
  }, { guard, limit: 'auth' });

  // Paystack's server calls this; the signature, made with our secret key, is what proves it.
  r.post('/billing/paystack/webhook', async ({ req }) => {
    const raw = await req.text();
    if (raw.length > 100_000 || !validSignature(raw, req.headers.get('x-paystack-signature'))) throw badRequest('Invalid signature', 'BAD_SIGNATURE');
    await handleEvent(JSON.parse(raw));
    return { received: true };
  }, { rawBody: true });

  r.post('/subscription/cancel', async ({ auth }) => {
    const sub = await getSubscription(auth.id);
    if (!isActive(sub) || sub!.source === 'admin' || sub!.one_time) {
      throw conflict('There is no cancellable subscription on this account', 'NOTHING_TO_CANCEL');
    }
    // Paystack makes the subscription moments after the first charge; until then there is nothing to stop.
    if (sub!.source === 'payment' && !(await stopRenewal(auth.id))) {
      throw conflict('Your subscription is still being set up. Please try again in a minute.', 'NOT_READY');
    }
    const row = await queryOne<SubscriptionRow>(
      'UPDATE subscriptions SET cancel_at_period_end = 1, updated_at = ? WHERE user_id = ? RETURNING *', [iso(), auth.id]);
    return { isPro: isActive(row), subscription: subscriptionDTO(row) };
  }, { guard });
}
