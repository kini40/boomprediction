import Link from 'next/link';
import type { ReactNode } from 'react';
import { SITE } from '@/lib/site';
import { LogoMark, Wordmark } from './Logo';
import { LinkButton } from './ui';
import { SiteFooter } from './SiteFooter';

/** Frame for pages anyone can open (no sign-in): brand bar, content, the site footer. */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-dark-surface">
      <header className="border-b border-dark-outline">
        <div className="mx-auto w-full max-w-4xl px-page-margin py-gutter-md flex items-center justify-between gap-gutter-md">
          <Link href="/" aria-label={SITE.name} className="flex items-center gap-gutter-sm">
            <LogoMark size={32} />
            <Wordmark className="text-headline-lg-mobile" />
          </Link>
          <nav aria-label="Account" className="flex items-center gap-gutter-sm">
            <LinkButton href="/auth" variant="secondary" size="sm">Log in</LinkButton>
            <LinkButton href="/auth?mode=register" size="sm">Register</LinkButton>
          </nav>
        </div>
      </header>
      <main className="flex-1 mx-auto w-full max-w-4xl px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">{children}</main>
      <SiteFooter />
    </div>
  );
}
