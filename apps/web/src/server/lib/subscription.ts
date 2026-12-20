import { iso, queryOne } from '../db';

export interface SubscriptionRow {
  id: string;
  user_id: string;
  plan_interval: 'monthly' | 'yearly';
  status: 'active' | 'canceled' | 'expired' | 'revoked';
  source: 'admin' | 'payment';
  current_period_end: string | null;
  cancel_at_period_end: number | boolean;
  /** Bought once (bank transfer): nothing renews it, so there is nothing to cancel. */
  one_time: number | boolean;
}

/** SQL predicate for an "active Pro" subscription row aliased as `s`. Bind the current instant (`iso()`) to its `?`. */
export const ACTIVE_SUB_SQL = `(s.status = 'active' AND (s.current_period_end IS NULL OR s.current_period_end > ?))`;

export function isActive(sub: SubscriptionRow | null): boolean {
  if (!sub) return false;
  if (sub.status !== 'active') return false;
  return !sub.current_period_end || sub.current_period_end > iso();
}

export function effectiveStatus(sub: SubscriptionRow | null): 'none' | SubscriptionRow['status'] {
  if (!sub) return 'none';
  if (sub.status === 'active' && !isActive(sub)) return 'expired';
  return sub.status;
}

export async function getSubscription(userId: string) {
  return queryOne<SubscriptionRow>('SELECT * FROM subscriptions WHERE user_id = ?', [userId]);
}

export async function isProUser(userId: string): Promise<boolean> {
  return isActive(await getSubscription(userId));
}

// Prices are in kobo (100 to the naira). The Paystack plans must charge exactly these, or checkout is refused.
export const PLANS = {
  monthly: { id: 'monthly', label: 'Monthly', priceKobo: 1_000_000, currency: 'NGN', interval: 'month' },
  yearly: { id: 'yearly', label: 'Yearly', priceKobo: 10_000_000, currency: 'NGN', interval: 'year', savesKobo: 2_000_000 },
} as const;
