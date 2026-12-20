import { effectiveStatus, isActive, type SubscriptionRow } from '../lib/subscription';

export interface UserRow {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  notifications_enabled: number;
  created_at: string;
}

export function subscriptionDTO(sub: SubscriptionRow | null) {
  if (!sub) return null;
  return {
    planInterval: sub.plan_interval,
    status: effectiveStatus(sub),
    source: sub.source,
    currentPeriodEnd: sub.current_period_end,
    cancelAtPeriodEnd: !!sub.cancel_at_period_end,
    oneTime: !!sub.one_time,
  };
}

export function userDTO(u: UserRow, sub: SubscriptionRow | null) {
  const isPro = isActive(sub);
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    notificationsEnabled: !!u.notifications_enabled,
    createdAt: u.created_at,
    isPro,
    subscription: subscriptionDTO(sub),
  };
}
