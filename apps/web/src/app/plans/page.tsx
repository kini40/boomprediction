'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { api, ApiError, fetcher } from '@/lib/api';
import { trackPixel, trackPurchase } from '@/lib/pixel';
import type { Subscription } from '@/lib/types';
import { useAuth } from '@/components/AuthProvider';
import { AppShell, PageHeader } from '@/components/AppShell';
import { Button, ErrorBox, Icon, LinkButton } from '@/components/ui';

interface PlansResponse {
  plans: { id: 'monthly' | 'yearly'; label: string; priceKobo: number; savesKobo?: number }[];
  features: string[]; aiDailyLimit: number; billing: boolean;
}
const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString('en-NG')}`;
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

export default function PlansPage() {
  const { user, ready, refreshUser } = useAuth();
  const { data } = useSWR<PlansResponse>('/plans', fetcher);
  const [pick, setPick] = useState<'monthly' | 'yearly'>('monthly');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const sub: Subscription | null = user?.subscription ?? null;
  const plan = data?.plans.find((p) => p.id === pick);

  // Paystack sends the buyer back here with ?reference=…
  const userId = user?.id;
  useEffect(() => {
    const reference = new URLSearchParams(window.location.search).get('reference');
    if (!userId || !reference) return;
    window.history.replaceState(null, '', '/plans');
    void run(async () => {
      const r = await api<{ payment: { value: number; currency: string } }>(`/subscription/verify?reference=${encodeURIComponent(reference)}`);
      trackPurchase(reference, r.payment);
    }, 'Payment received. Pro is unlocked.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  async function pay(method: 'card' | 'transfer') {
    setBusy(true); setErr(null); setDone(null);
    try {
      const { url } = await api<{ url: string }>('/subscription/checkout', { body: { interval: pick, method } });
      trackPixel('InitiateCheckout');
      // Leaving at once can cancel the event before it is sent.
      if (window.fbq) await new Promise((done) => setTimeout(done, 300));
      window.location.assign(url);
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Something went wrong.'); setBusy(false); }
  }

  // A transfer buys one period: nothing renews, and more can be added before it ends.
  const paidOnce = !!user?.isPro && sub?.source === 'payment' && sub.oneTime;
  const canPayCard = !!user && !user.isPro;
  const period = pick === 'monthly' ? 'month' : 'year';

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setErr(null); setDone(null);
    try { await fn(); await refreshUser(); setDone(ok); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Something went wrong.'); } finally { setBusy(false); }
  }

  return (
    <AppShell>
      <PageHeader title="Premier Predictz" back={user ? '/settings' : '/'} />
      <main className="px-page-margin lg:px-gutter-xl lg:max-w-xl flex flex-col gap-gutter-xl pb-gutter-xl">
        <div className="text-center flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-title-md text-dark-on-surface">Premier Predictz AI Premium</h2>
          <p className="font-body text-body-sm text-dark-on-surface-variant">Side-by-side plans with nothing hidden.</p>
        </div>

        <div className="grid grid-cols-2 gap-gutter-md items-stretch">
          {data?.plans.map((p) => {
            const on = pick === p.id;
            return (
              <button key={p.id} type="button" aria-pressed={on} onClick={() => setPick(p.id)}
                className={`h-full rounded-lg bg-dark-surface-container p-gutter-lg flex flex-col items-start justify-between gap-gutter-sm text-left transition-colors duration-state-change ${on ? 'border-2 border-dark-primary' : 'border border-dark-outline hover:border-dark-on-surface-variant'}`}>
                <div className="w-full flex items-center justify-between">
                  <span className="font-label text-label-md text-dark-on-surface-variant">{p.label}</span>
                  {on && <Icon name="check_circle" fill className="text-title-md text-dark-primary" />}
                </div>
                <span className="font-display text-headline-lg-mobile text-dark-on-surface tabular-nums">{naira(p.priceKobo)}</span>
                {p.savesKobo && <span className="rounded-full bg-dark-surface-container-high text-dark-secondary px-gutter-sm py-0.5 font-label text-label-sm tabular-nums">Save {naira(p.savesKobo)}</span>}
              </button>
            );
          })}
        </div>

        <section aria-labelledby="included-heading" className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md">
          <h3 id="included-heading" className="font-label text-label-sm text-dark-on-surface-variant uppercase tracking-wider text-center">What&apos;s Included</h3>
          <ul className="flex flex-col gap-gutter-md">
            {data?.features.map((f) => <li key={f} className="flex items-center gap-gutter-sm"><Icon name="bolt" className="text-title-md text-dark-primary" /><span className="font-body text-body-md text-dark-on-surface">{f}</span></li>)}
          </ul>
          {data && <p className="font-body text-body-sm text-dark-on-surface-variant text-center">AI requests: {data.aiDailyLimit} a day.</p>}
        </section>

        <p className="font-body text-body-sm text-dark-on-surface-variant text-center">Free for everyone: predictions, match analytics, form and head to head, pick history, the scanner&apos;s basic filters and the prediction slip.</p>

        {user && <section aria-labelledby="sub-summary-heading" className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-sm">
          <h3 id="sub-summary-heading" className="font-headline text-title-md text-dark-on-surface">Current Subscription</h3>
          {[
            ['Plan', user?.isPro ? `Pro ${sub?.planInterval === 'yearly' ? 'Yearly' : 'Monthly'}` : 'Free'],
            ['Status', user?.isPro ? (sub?.cancelAtPeriodEnd ? 'Cancels at period end' : 'Active') : sub?.status === 'expired' ? 'Expired' : 'No active plan'],
            [user?.isPro && !sub?.cancelAtPeriodEnd && !sub?.oneTime ? 'Next Renewal' : 'Access Ends', user?.isPro ? date(sub?.currentPeriodEnd ?? null) : '—'],
          ].map(([k, v], i, a) => (
            <div key={k} className={`flex justify-between font-body text-body-sm py-1 tabular-nums ${i < a.length - 1 ? 'border-b border-dark-outline-variant' : ''}`}><span className="text-dark-on-surface-variant">{k}</span><span className="text-dark-on-surface">{v}</span></div>
          ))}
        </section>}

        {err && <ErrorBox message={err} />}
        {done && <div role="status" className="rounded-DEFAULT bg-dark-success-container border border-dark-success text-dark-on-success-container px-gutter-lg py-gutter-md font-label text-label-md">{done}</div>}

        <div className="flex flex-col gap-gutter-sm items-center">
          {data?.billing && (canPayCard || paidOnce) && plan && (
            <>
              {canPayCard && (
                <>
                  <Button size="lg" disabled={busy} onClick={() => void pay('card')}>
                    <Icon name="workspace_premium" className="text-title-md" />Subscribe for {naira(plan.priceKobo)}/{pick === 'monthly' ? 'mo' : 'yr'}
                  </Button>
                  <p className="font-label text-label-sm text-dark-on-surface-variant text-center">Card payment on Paystack. Renews automatically until you cancel.</p>
                </>
              )}
              <Button size="lg" variant="secondary" disabled={busy} onClick={() => void pay('transfer')}>
                <Icon name="account_balance" className="text-title-md" />{paidOnce ? `Add a ${period} by transfer or USSD` : `Pay ${naira(plan.priceKobo)} by transfer or USSD`}
              </Button>
              <p className="font-label text-label-sm text-dark-on-surface-variant text-center">One {period} of Pro: pay by bank transfer, USSD, your bank or QR on Paystack. It does not renew automatically.</p>
            </>
          )}
          {!user ? (
            ready && (
              <>
                <LinkButton href="/auth?mode=register&next=/plans" size="lg">
                  <Icon name="workspace_premium" className="text-title-md" />Register for Premium
                </LinkButton>
                <p className="font-label text-label-sm text-dark-on-surface-variant text-center">
                  Predictions stay free without an account.{' '}
                  <Link href="/auth?next=/plans" className="text-dark-primary hover:underline">Already registered? Log in</Link>
                </p>
              </>
            )
          ) : user.isPro ? (
            paidOnce ? null : sub?.source === 'payment'
              ? <Button variant="secondary" size="lg" disabled={busy || sub.cancelAtPeriodEnd} onClick={() => void run(() => api('/subscription/cancel', { method: 'POST', body: {} }), 'Your plan will not renew. You keep Pro until the period ends.')}>
                  {sub.cancelAtPeriodEnd ? 'Cancellation scheduled' : 'Cancel plan'}
                </Button>
              : <p className="font-label text-label-sm text-dark-on-surface-variant text-center">Your Pro access is managed by an administrator.</p>
          ) : !data?.billing && (
            <p className="font-label text-label-sm text-dark-on-surface-variant text-center">Paid plans are not available yet — an administrator can grant Pro access.</p>
          )}
        </div>
      </main>
    </AppShell>
  );
}
