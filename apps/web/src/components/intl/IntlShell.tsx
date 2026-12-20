import Link from 'next/link';
import type { ReactNode } from 'react';
import { DICTS, LANGS, intlPath, PAGE_KEYS, type Lang, type PageKey } from '@/lib/i18n';
import { EN_PATH } from '@/lib/i18n';
import { SITE } from '@/lib/site';
import { LogoMark, Wordmark } from '../Logo';
import { LinkButton } from '../ui';
import { HtmlLang } from './HtmlLang';

const SHARED: readonly PageKey[] = ['hub', 'today', 'tomorrow', 'acca', 'ucl', 'uel'];
const LEGAL = ['terms', 'privacy', 'responsible-gambling', 'disclaimer', 'contact'] as const;
const LEGAL_NAMES: Record<Lang, Record<(typeof LEGAL)[number], string>> = {
  it: { terms: 'Termini e condizioni', privacy: 'Privacy', 'responsible-gambling': 'Gioco responsabile', disclaimer: 'Avvertenza', contact: 'Contatti' },
  fr: { terms: 'Conditions générales', privacy: 'Confidentialité', 'responsible-gambling': 'Jeu responsable', disclaimer: 'Avertissement', contact: 'Contact' },
  de: { terms: 'Nutzungsbedingungen', privacy: 'Datenschutz', 'responsible-gambling': 'Verantwortungsvolles Spielen', disclaimer: 'Haftungsausschluss', contact: 'Kontakt' },
  pl: { terms: 'Regulamin', privacy: 'Prywatność', 'responsible-gambling': 'Odpowiedzialna gra', disclaimer: 'Zastrzeżenie', contact: 'Kontakt' },
  es: { terms: 'Términos y condiciones', privacy: 'Privacidad', 'responsible-gambling': 'Juego responsable', disclaimer: 'Aviso legal', contact: 'Contacto' },
  nl: { terms: 'Voorwaarden', privacy: 'Privacy', 'responsible-gambling': 'Verantwoord gokken', disclaimer: 'Disclaimer', contact: 'Contact' },
};

const link = 'font-body text-body-md text-dark-on-surface-variant hover:text-dark-primary';

/** Frame for the translated pages: brand bar, content and a footer in the page's own language. */
export function IntlShell({ lang, pageKey, children }: { lang: Lang; pageKey: PageKey; children: ReactNode }) {
  const d = DICTS[lang];
  const shared = SHARED.includes(pageKey);
  return (
    <div className="min-h-screen flex flex-col bg-dark-surface">
      <HtmlLang lang={d.htmlLang} />
      <header className="border-b border-dark-outline">
        <div className="mx-auto w-full max-w-4xl px-page-margin py-gutter-md flex items-center justify-between gap-gutter-md">
          <Link href={`/${lang}`} aria-label={SITE.name} className="flex items-center gap-gutter-sm">
            <LogoMark size={32} />
            <Wordmark className="text-headline-lg-mobile" />
          </Link>
          <nav aria-label="Account" className="flex items-center gap-gutter-sm">
            <LinkButton href="/auth" variant="secondary" size="sm">{d.ui.login}</LinkButton>
            <LinkButton href="/auth?mode=register" size="sm">{d.ui.register}</LinkButton>
          </nav>
        </div>
      </header>
      <main className="flex-1 mx-auto w-full max-w-4xl px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">{children}</main>
      <footer className="border-t border-dark-outline bg-dark-surface-container-low">
        <div className="mx-auto w-full max-w-4xl px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
          <p className="font-body text-body-md text-dark-on-surface-variant text-pretty max-w-xl">{d.ui.tagline}</p>
          <nav aria-label={d.ui.allPages} className="flex flex-col gap-gutter-sm">
            <h2 className="font-headline text-title-md text-dark-on-surface">{d.ui.allPages}</h2>
            <ul className="flex flex-wrap gap-x-gutter-lg gap-y-gutter-xs">
              <li><Link href={`/${lang}`} className={link}>{d.pages.hub.h1}</Link></li>
              {PAGE_KEYS.filter((k) => k !== 'hub').map((k) => <li key={k}><Link href={intlPath(lang, k)} className={link}>{d.pages[k].h1}</Link></li>)}
            </ul>
          </nav>
          <nav aria-label={d.ui.languages} className="flex flex-col gap-gutter-sm">
            <h2 className="font-headline text-title-md text-dark-on-surface">{d.ui.languages}</h2>
            <ul className="flex flex-wrap gap-x-gutter-lg gap-y-gutter-xs">
              {LANGS.filter((l) => l !== lang).map((l) => (
                <li key={l}><Link href={intlPath(l, shared ? pageKey : 'hub')} hrefLang={DICTS[l].hreflang} lang={DICTS[l].htmlLang} className={link}>{DICTS[l].langName}</Link></li>
              ))}
              <li><Link href={shared ? EN_PATH[pageKey as keyof typeof EN_PATH] : '/'} hrefLang="en" lang="en" className={link}>{d.ui.english}</Link></li>
            </ul>
          </nav>
          <nav aria-label={d.ui.legal} className="flex flex-col gap-gutter-sm">
            <h2 className="font-headline text-title-md text-dark-on-surface">{d.ui.legal} <span className="font-body text-body-sm text-dark-on-surface-variant">{d.ui.legalNote}</span></h2>
            <ul className="flex flex-wrap gap-x-gutter-lg gap-y-gutter-xs">
              {LEGAL.map((s) => <li key={s}><Link href={`/${s}`} hrefLang="en" lang="en" className={link}>{LEGAL_NAMES[lang][s]}</Link></li>)}
              <li><Link href="/history" hrefLang="en" lang="en" className={link}>{d.ui.trackRecord}</Link></li>
            </ul>
          </nav>
          <p className="font-label text-label-sm text-dark-on-surface-variant text-pretty">{d.ui.responsible}</p>
          <p className="font-label text-label-sm text-dark-on-surface-variant">© {new Date().getFullYear()} {SITE.name}</p>
        </div>
      </footer>
    </div>
  );
}
