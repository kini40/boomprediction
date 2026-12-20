'use client';
import Link from 'next/link';
import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { usePreferences } from '@/lib/prefs';
import type { Odds, TipOutcome } from '@/lib/types';

export function Icon({ name, fill, className = '' }: { name: string; fill?: boolean; className?: string }) {
  return <span aria-hidden="true" className={`material-symbols-outlined ${fill ? 'icon-fill' : ''} ${className}`}>{name}</span>;
}

/** A password box with an eye button that shows or hides what was typed. */
export function PasswordInput({ className = '', ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input {...rest} type={shown ? 'text' : 'password'} spellCheck={false} autoCapitalize="none" autoCorrect="off" className={`${className} pr-12`} />
      <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? 'Hide password' : 'Show password'} title={shown ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex items-center px-gutter-md rounded-DEFAULT text-dark-on-surface-variant hover:text-dark-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary">
        <Icon name={shown ? 'visibility_off' : 'visibility'} className="text-title-md" />
      </button>
    </div>
  );
}

const BTN = 'inline-flex items-center justify-center gap-gutter-sm rounded-DEFAULT font-label uppercase tracking-wide transition-colors duration-state-change ease-state-change disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary';
const VARIANT = {
  primary: 'bg-dark-primary text-dark-on-primary hover:bg-dark-secondary shadow-[0_4px_18px_-6px_rgba(225,6,0,0.7)]',
  secondary: 'bg-dark-surface-container-high text-dark-on-surface border border-dark-outline hover:border-dark-primary',
  ai: 'bg-ai-indigo text-on-ai-indigo hover:opacity-90',
  ghost: 'text-dark-on-surface-variant hover:text-dark-on-surface',
  danger: 'bg-dark-error-container text-dark-on-error-container border border-dark-error hover:opacity-90',
} as const;
const SIZE = { md: 'px-gutter-lg py-2 text-label-md', lg: 'px-gutter-xl py-3 text-label-lg w-full', sm: 'px-gutter-md py-1.5 text-label-sm' } as const;
type Look = { variant?: keyof typeof VARIANT; size?: keyof typeof SIZE; className?: string };
const look = ({ variant = 'primary', size = 'md', className = '' }: Look) => `${BTN} ${VARIANT[variant]} ${SIZE[size]} ${className}`;

export function Button({ variant, size, className, children, ...rest }: Look & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...rest} className={look({ variant, size, className })}>{children}</button>;
}
export function LinkButton({ href, variant, size, className, children }: Look & { href: string; children: ReactNode }) {
  return <Link href={href} className={look({ variant, size, className })}>{children}</Link>;
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-gutter-sm py-section text-dark-on-surface-variant font-label text-label-md">
      <span className="w-4 h-4 rounded-full border-2 border-dark-outline border-t-dark-primary animate-spin" />
      {label}…
    </div>
  );
}
export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-DEFAULT bg-dark-error-container border border-dark-error text-dark-on-error-container px-gutter-lg py-gutter-md font-label text-label-md flex items-center justify-between gap-gutter-md">
      <span>{message}</span>
      {onRetry && <button onClick={onRetry} className="underline shrink-0">Retry</button>}
    </div>
  );
}
export function Empty({ icon = 'inbox', children }: { icon?: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-dark-outline px-gutter-lg py-section text-center flex flex-col items-center gap-gutter-sm text-dark-on-surface-variant">
      <Icon name={icon} className="text-headline-lg" />
      <p className="font-body text-body-sm">{children}</p>
    </div>
  );
}

/** Segmented pill toggle (Standings / Top Scorers, auth tabs). */
export function Segmented<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex rounded-full bg-dark-surface-container border border-dark-outline p-0.5">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={`rounded-full px-gutter-md py-1 font-label text-label-sm transition-colors duration-state-change ${value === o.value ? 'bg-dark-primary text-dark-on-primary' : 'text-dark-on-surface-variant hover:text-dark-on-surface'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function OutcomeBadge({ outcome, confidence }: { outcome: TipOutcome; confidence: number }) {
  const tone = outcome === 'won'
    ? 'bg-dark-success-container text-dark-on-success-container'
    : outcome === 'lost'
      ? 'bg-dark-error-container text-dark-on-error-container'
      : 'bg-dark-primary-container text-dark-on-primary-container';
  const text = outcome === 'won' ? `Won · ${confidence}%` : outcome === 'lost' ? `Lost · ${confidence}%` : `${confidence}%`;
  return <span className={`rounded-full px-gutter-sm py-0.5 font-label text-label-sm tabular-nums whitespace-nowrap ${tone}`}>{text}</span>;
}

/**
 * Bookmaker price next to the model's view: best odds on offer, what the bookmakers think the chance is (their margin
 * removed), and how far the model is from them. Renders nothing when no odds are known. The gap is deliberately not
 * coloured: in the backtest the bookmakers were the more accurate side, so a gap is not a signal to bet.
 */
export function OddsLine({ odds, compact = false }: { odds: Odds | null | undefined; compact?: boolean }) {
  // A display choice: some people would rather not see prices.
  const hidden = usePreferences().data?.hideOdds;
  if (!odds || hidden) return null;
  const edge = Math.round(odds.edge);
  const title = `Best price ${odds.price.toFixed(2)} at ${odds.bookmaker}. ${odds.books} bookmaker${odds.books === 1 ? '' : 's'} put the chance at ${odds.implied.toFixed(1)}% once their margin is removed.`;
  return (
    <span title={title} className="flex flex-wrap items-center gap-x-gutter-sm font-label text-label-sm tabular-nums text-dark-on-surface-variant">
      <span>{compact ? '@' : 'Best odds'} <span className="text-dark-on-surface">{odds.price.toFixed(2)}</span>{!compact && <> · {odds.bookmaker}</>}</span>
      <span>{compact ? 'Mkt' : 'Bookmakers'} {Math.round(odds.implied)}%</span>
      <span>{compact ? '' : 'Model '}{edge > 0 ? '+' : ''}{edge} pts</span>
    </span>
  );
}

/** A labelled on/off row. */
export function Switch({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="p-gutter-lg flex items-center justify-between gap-gutter-md">
      <span className="font-body text-body-md text-dark-on-surface">{label}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
        className={`w-11 h-6 rounded-full p-0.5 flex items-center shrink-0 transition-colors duration-state-change ${on ? 'bg-dark-primary' : 'bg-dark-surface-container-high border border-dark-outline'}`}>
        <span className={`w-5 h-5 rounded-full transition-transform ${on ? 'translate-x-5 bg-dark-on-primary' : 'translate-x-0 bg-dark-on-surface-variant'}`} />
      </button>
    </div>
  );
}

export function ProTag({ className = 'bg-white text-dark-primary font-bold' }: { className?: string }) {
  return <span className={`rounded-full px-1.5 py-0.5 font-label text-label-sm ${className}`}>PRO</span>;
}

export const SPORTS = [{ id: 'football', label: 'Football', icon: 'sports_soccer' }] as const;
export const sportIcon = (s: string) => SPORTS.find((x) => x.id === s)?.icon ?? 'sports';

/** Remote image that quietly disappears (letting the caller show a fallback) if it fails to load. */
function useImage(src?: string | null) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  return { ok: !!src && !bad, onError: () => setBad(true) };
}

export function Crest({ colors, logo, size = 'md' }: { colors: { primary: string; secondary: string }; logo?: string | null; size?: 'sm' | 'md' | 'lg' }) {
  const img = useImage(logo);
  const box = size === 'lg' ? 'w-16 h-16' : size === 'sm' ? 'w-6 h-6' : 'w-11 h-11';
  const inner = size === 'lg' ? 'w-10 h-10' : size === 'sm' ? 'w-4 h-4' : 'w-7 h-7';
  return (
    <div className={`${box} rounded-full bg-dark-surface-container-high border border-dark-outline flex items-center justify-center shrink-0 overflow-hidden`}>
      {img.ok ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo!} alt="" loading="lazy" referrerPolicy="no-referrer" onError={img.onError} className={`${inner} object-contain`} />
      ) : (
        <svg className={inner} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path d="M8 7H24V17C24 22.5 16 26 16 26C16 26 8 22.5 8 17V7Z" fill={colors.primary} stroke={colors.secondary} strokeWidth="1.5" />
          <circle cx="16" cy="15" r="4" fill={colors.secondary} />
        </svg>
      )}
    </div>
  );
}

/** Player headshot with initials as the fallback. */
export function PlayerPhoto({ src, name, size = 'md' }: { src?: string | null; name: string; size?: 'sm' | 'md' | 'lg' }) {
  const img = useImage(src);
  const box = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-12 h-12 lg:w-14 lg:h-14' : 'w-9 h-9';
  const initials = name.split(/\s+/).filter(Boolean).slice(-2).map((w) => w[0]).join('').toUpperCase();
  return (
    <span className={`${box} rounded-full bg-dark-surface-container-high border border-dark-outline overflow-hidden shrink-0 inline-flex items-center justify-center font-label text-label-sm text-dark-on-surface-variant`}>
      {img.ok ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src!} alt="" loading="lazy" referrerPolicy="no-referrer" onError={img.onError} className="w-full h-full object-cover object-top" />
      ) : initials}
    </span>
  );
}

/** A competition's logo on a round white badge (logos are drawn for light backgrounds). */
export function LeagueLogo({ src, className = 'w-20 h-20' }: { src?: string | null; className?: string }) {
  const img = useImage(src);
  return (
    <span className={`${className} rounded-full bg-white/95 shadow-lg shadow-black/40 inline-flex items-center justify-center shrink-0 overflow-hidden`}>
      {img.ok ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src!} alt="" referrerPolicy="no-referrer" onError={img.onError} className="w-3/5 h-3/5 object-contain" />
      ) : <Icon name="sports_soccer" className="text-4xl text-field" />}
    </span>
  );
}

/** Country flag when the competition has one, otherwise its logo (international tournaments have no country). */
export function LeagueMark({ league, className = 'w-4 h-4' }: { league: { flagUrl?: string | null; logoUrl?: string | null }; className?: string }) {
  const src = league.flagUrl ?? league.logoUrl;
  const img = useImage(src);
  if (!img.ok) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src!} alt="" loading="lazy" referrerPolicy="no-referrer" onError={img.onError} className={`${className} rounded-full object-cover shrink-0 ${league.flagUrl ? '' : 'object-contain bg-white/90 p-px'}`} />;
}

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }).toUpperCase();
}
export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
