'use client';

import { useEffect, useState } from 'react';

/**
 * Google Analytics 4, loaded only after the visitor accepts. Nothing is requested from Google and no analytics
 * cookie is set until then; declining (or never answering) keeps the site exactly as it was. The choice is kept in the
 * browser, can be changed from "Cookie settings" in the footer, and the whole thing is off when no measurement ID is set.
 */
const GA_ID = process.env.NEXT_PUBLIC_GA_ID ?? '';
const KEY = 'pp_analytics_consent';
const OPEN_EVENT = 'pp-cookie-settings';

type Choice = 'granted' | 'denied';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    [flag: `ga-disable-${string}`]: boolean | undefined;
  }
}

function readChoice(): Choice | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'granted' || v === 'denied' ? v : null;
  } catch {
    return null;
  }
}

function loadAnalytics() {
  if (!GA_ID || document.getElementById('ga-loader')) return;
  window[`ga-disable-${GA_ID}`] = false;
  window.dataLayer = window.dataLayer || [];
  // gtag needs the real `arguments` object, so this cannot be an arrow function.
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', GA_ID);
  const s = document.createElement('script');
  s.id = 'ga-loader';
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
  document.head.appendChild(s);
}

/** Stop sending and remove the cookies Google set (they are on this site's own domain). */
function stopAnalytics() {
  if (!GA_ID) return;
  window[`ga-disable-${GA_ID}`] = true;
  const host = location.hostname;
  const domains = [host, `.${host}`, `.${host.split('.').slice(-2).join('.')}`];
  for (const part of document.cookie.split(';')) {
    const name = part.split('=')[0].trim();
    if (name !== '_ga' && !name.startsWith('_ga_') && name !== '_gid') continue;
    for (const d of domains) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=${d}`;
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
}

export function Analytics() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!GA_ID) return;
    const choice = readChoice();
    if (choice === 'granted') loadAnalytics();
    else if (choice === null) setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, reopen);
    return () => window.removeEventListener(OPEN_EVENT, reopen);
  }, []);

  if (!GA_ID || !open) return null;

  const choose = (c: Choice) => {
    try { localStorage.setItem(KEY, c); } catch { /* private mode: the choice just lasts until the tab closes */ }
    if (c === 'granted') loadAnalytics();
    else stopAnalytics();
    setOpen(false);
  };

  return (
    <div role="dialog" aria-label="Analytics cookies"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-lg border border-dark-outline bg-dark-surface-container-high p-gutter-md shadow-lg flex flex-col gap-gutter-md">
      <p className="font-body text-body-sm text-dark-on-surface text-pretty">
        We would like to use Google Analytics cookies to count visits and see which pages are useful. They are optional and
        nothing is sent to Google unless you accept. See our <a href="/privacy" className="text-dark-primary hover:underline">privacy policy</a>.
      </p>
      <div className="flex flex-wrap justify-end gap-gutter-sm">
        <button type="button" onClick={() => choose('denied')}
          className="rounded-full border border-dark-outline px-gutter-lg py-2 font-label text-label-md text-dark-on-surface hover:bg-dark-surface-container transition-colors">
          Decline
        </button>
        <button type="button" onClick={() => choose('granted')}
          className="rounded-full bg-dark-primary px-gutter-lg py-2 font-label text-label-md text-dark-on-primary hover:bg-dark-secondary transition-colors">
          Accept
        </button>
      </div>
    </div>
  );
}

/** Footer link that reopens the banner so a visitor can change their mind. Renders nothing when analytics is off. */
export function CookieSettingsButton({ className = '' }: { className?: string }) {
  if (!GA_ID) return null;
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      Cookie settings
    </button>
  );
}
