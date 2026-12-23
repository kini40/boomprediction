'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import type { Accuracy } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { LogoMark, Wordmark } from './Logo';
import { Icon, LinkButton, Spinner } from './ui';

type NavItem = { href: string; label: string; icon: string };
const HOME = { href: '/', label: 'Home', icon: 'home' };
const SCANNER = { href: '/scanner', label: 'Fixture Scanner', icon: 'filter_alt' };
const SLIP = { href: '/slip', label: 'Prediction Slip', icon: 'receipt_long' };
const AI = { href: '/ai', label: 'AI Analyst', icon: 'auto_awesome' };
const SAVED = { href: '/saved', label: 'Saved', icon: 'bookmark' };
const NOTIFICATIONS = { href: '/notifications', label: 'Notifications', icon: 'notifications' };
const HISTORY = { href: '/history', label: 'History', icon: 'history' };
const ANALYTICS = { href: '/analytics', label: 'Analytics', icon: 'query_stats' };
const PLANS = { href: '/plans', label: 'Plans', icon: 'workspace_premium' };
const SETTINGS = { href: '/settings', label: 'Settings', icon: 'settings' };
const MORE = { href: '/more', label: 'More', icon: 'menu' };
// Visitors without an account get "Log in" where members have their own pages.
const LOG_IN = { href: '/auth', label: 'Log in', icon: 'login' };

const MEMBER_NAV = [HOME, SCANNER, SLIP, AI, SAVED, NOTIFICATIONS, HISTORY, ANALYTICS, PLANS, SETTINGS];
const VISITOR_NAV = [HOME, SCANNER, SLIP, AI, HISTORY, ANALYTICS, PLANS, LOG_IN];
const MEMBER_DOCK = [HOME, SCANNER, SLIP, SAVED, MORE];
const VISITOR_DOCK = [HOME, SCANNER, SLIP, MORE, LOG_IN];

/** The sections this person can open, and how many notifications are waiting. */
export function useNav() {
  const { user, ready } = useAuth();
  const { data } = useSWR<{ unread: number }>(user ? '/notifications/unread' : null, fetcher, { refreshInterval: 60_000 });
  const visitor = ready && !user;
  const sidebar: NavItem[] = visitor ? VISITOR_NAV : user?.role === 'admin' ? [...MEMBER_NAV, { href: '/admin', label: 'Admin Panel', icon: 'admin_panel_settings' }] : MEMBER_NAV;
  return { sidebar, dock: visitor ? VISITOR_DOCK : MEMBER_DOCK, unread: data?.unread ?? 0 };
}

const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'));

/** Below this many settled picks a percentage is noise, so show a dash instead. */
const MIN_PICKS = 10;

export function AccuracyCard() {
  const { data } = useSWR<Accuracy>('/stats/accuracy', fetcher, { revalidateOnFocus: false });
  return (
    <div className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-xs">
      <span className="font-label text-label-sm text-dark-on-surface-variant">30-Day AI Accuracy</span>
      <span className="font-display text-headline-lg text-dark-success tabular-nums">
        {data?.accuracy30d != null && data.picks30d >= MIN_PICKS ? `${data.accuracy30d}%` : '—'}
      </span>
      {data && (
        <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">
          {data.picks30d >= MIN_PICKS ? `${data.verifiedPicks} verified picks` : `Building track record · ${data.verifiedPicks} verified`}
        </span>
      )}
    </div>
  );
}

/**
 * The frame around every app screen. Pages are public by default; `requireAuth` (and `admin`) are for the few screens
 * that belong to an account.
 */
export function AppShell({ children, requireAuth = false, admin = false }: { children: ReactNode; requireAuth?: boolean; admin?: boolean }) {
  const { user, ready } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const gated = requireAuth || admin;
  const wasSignedIn = useRef(false);
  const { sidebar, dock, unread } = useNav();

  useEffect(() => {
    if (!ready || !gated) return;
    if (user) {
      wasSignedIn.current = true;
      if (admin && user.role !== 'admin') router.replace('/');
    } else {
      // Signing out leads home; arriving without an account leads to the sign-in form and back again.
      router.replace(wasSignedIn.current ? '/' : `/auth?next=${encodeURIComponent(path)}`);
    }
  }, [ready, user, gated, admin, path, router]);

  // Public pages render straight away, so visitors and search engines never wait for a session check.
  if (gated && (!ready || !user || (admin && user.role !== 'admin'))) {
    return <div className="min-h-screen flex items-center justify-center"><Spinner /></div>;
  }


  return (
    <div className="min-h-screen flex bg-dark-surface">
      <aside className="hidden lg:flex sticky top-0 h-screen w-64 shrink-0 bg-dark-surface-container-low border-r border-dark-outline p-gutter-xl flex-col justify-between">
        <div className="flex flex-col gap-gutter-xl min-h-0">
          <Link href="/" className="flex items-center gap-gutter-sm">
            <LogoMark size={30} />
            <Wordmark className="text-[22px] leading-none" />
          </Link>
          <nav aria-label="Desktop navigation" className="flex flex-col gap-gutter-xs overflow-y-auto min-h-0">
            {sidebar.map((n) => {
              const active = isActive(path, n.href);
              return (
                <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-gutter-md rounded-DEFAULT px-gutter-lg py-2.5 font-label text-label-lg transition-colors duration-state-change ease-state-change ${active ? 'bg-dark-primary text-dark-on-primary' : 'text-dark-on-surface-variant hover:bg-dark-surface-container hover:text-dark-on-surface'}`}>
                  <Icon name={n.icon} fill={active} className="text-title-md" />
                  <span>{n.label}</span>
                  {n.href === '/notifications' && unread > 0 && <span className={`ml-auto rounded-full px-gutter-sm font-label text-label-sm tabular-nums ${active ? 'bg-dark-surface text-dark-primary' : 'bg-dark-primary text-dark-on-primary'}`}>{unread}<span className="sr-only"> unread</span></span>}
                </Link>
              );
            })}
          </nav>
        </div>
        <AccuracyCard />
      </aside>

      <div className="flex-1 min-w-0 pb-28 lg:pb-0">
        <div className="mx-auto w-full max-w-md lg:max-w-none">{children}</div>
      </div>

      <nav aria-label="Primary navigation" className="lg:hidden fixed bottom-4 left-1/2 -translate-x-1/2 w-[calc(100%-32px)] max-w-[358px] z-30 rounded-full bg-dark-surface-container-high border border-dark-outline px-gutter-xl py-gutter-md flex items-center justify-between">
        {dock.map((n) => {
          const active = isActive(path, n.href);
          return (
            <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined}
              className={`inline-flex flex-col items-center gap-0.5 rounded-sm ${active ? 'text-dark-primary' : 'text-dark-on-surface-variant hover:text-dark-on-surface'}`}>
              <span className="relative">
                <Icon name={n.icon} fill={active} className="text-headline-lg-mobile" />
                {n.href === '/more' && unread > 0 && <span aria-hidden="true" className="absolute top-0 -right-0.5 w-2 h-2 rounded-full bg-dark-primary" />}
              </span>
              <span className="sr-only">{n.label}{n.href === '/more' && unread > 0 ? `, ${unread} unread notifications` : ''}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/** Home page header: a greeting for members; for visitors the page title and the way in. */
export function GreetingHeader({ desktopLabel = 'Welcome back,' }: { desktopLabel?: string }) {
  const { user, ready } = useAuth();
  if (!user) {
    return (
      <header className="px-page-margin lg:px-gutter-xl pt-gutter-xl lg:pt-gutter-lg pb-gutter-md lg:pb-gutter-lg lg:border-b lg:border-dark-outline flex items-center justify-between gap-gutter-md">
        <div className="flex flex-col min-w-0">
          <span className="font-label text-label-sm text-dark-on-surface-variant">Free daily tips</span>
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-dark-on-surface tracking-tight">Football Tips &amp; Predictions</h1>
        </div>
        {ready && (
          <nav aria-label="Account" className="flex items-center gap-gutter-sm shrink-0">
            <LinkButton href="/auth" variant="secondary" size="sm">Log in</LinkButton>
            <span className="hidden sm:contents"><LinkButton href="/auth?mode=register" size="sm">Register</LinkButton></span>
          </nav>
        )}
      </header>
    );
  }
  return (
    <header className="px-page-margin lg:px-gutter-xl pt-gutter-xl lg:pt-gutter-lg pb-gutter-md lg:pb-gutter-lg lg:border-b lg:border-dark-outline flex items-center justify-between gap-gutter-md">
      <div className="flex flex-col min-w-0">
        <span className="font-label text-label-sm text-dark-on-surface-variant"><span className="lg:hidden">Hello,</span><span className="hidden lg:inline">{desktopLabel}</span></span>
        <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-dark-on-surface tracking-tight uppercase truncate">{user.name}</h1>
      </div>
    </header>
  );
}

export function PageHeader({ title, back, right, tag: Heading = 'h1' }: { title: string; back?: string; right?: ReactNode; tag?: 'h1' | 'p' }) {
  return (
    <header className="px-page-margin lg:px-gutter-xl pt-gutter-xl pb-gutter-md flex items-center justify-between gap-gutter-md">
      <div className="flex items-center gap-gutter-md min-w-0">
        {back && (
          <Link href={back} aria-label="Back" className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-dark-surface-container text-dark-on-surface border border-dark-outline hover:bg-dark-surface-container-high shrink-0">
            <Icon name="chevron_left" className="text-title-md" />
          </Link>
        )}
        <Heading className="font-headline text-headline-lg-mobile lg:text-headline-lg text-dark-on-surface truncate">{title}</Heading>
      </div>
      {right}
    </header>
  );
}
