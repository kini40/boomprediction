import Link from 'next/link';
import { CookieSettingsButton } from './Analytics';
import { LogoMark, Wordmark } from './Logo';
import { DICTS, LANGS, intlPath } from '@/lib/i18n';
import { ACCA_PAGE, CONTACT, DATE_PAGES, DAYS_MON_FIRST, LEAGUE_PAGES, LEGAL_PAGES, MARKET_PAGES, SITE } from '@/lib/site';

const HEAD = 'font-headline text-label-lg text-dark-on-surface';
const LINK = 'font-body text-body-md text-dark-on-surface-variant hover:text-dark-primary transition-colors';

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <nav aria-label={title} className="flex flex-col gap-gutter-sm">
      <h2 className={HEAD}>{title}</h2>
      <ul className="flex flex-col gap-gutter-xs">{children}</ul>
    </nav>
  );
}
const Item = ({ href, children, hrefLang, lang }: { href: string; children: React.ReactNode; hrefLang?: string; lang?: string }) => <li><Link href={href} hrefLang={hrefLang} lang={lang} className={LINK}>{children}</Link></li>;
const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <li><a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>{children}</a></li>
);

export function SiteFooter({ className = '' }: { className?: string }) {
  const contact = CONTACT.email || CONTACT.facebook || CONTACT.telegram || CONTACT.whatsapp || CONTACT.x;
  return (
    <footer className={`border-t border-dark-outline bg-dark-surface-container-low px-page-margin lg:px-gutter-xl py-gutter-xl flex flex-col gap-gutter-xl ${className}`}>
      <div className="grid grid-cols-2 lg:grid-cols-7 gap-gutter-xl">
        <div className="col-span-2 flex flex-col gap-gutter-md">
          <Link href="/" aria-label={SITE.name} className="flex items-center gap-gutter-sm w-fit">
            <LogoMark size={40} />
            <Wordmark className="text-headline-lg" />
          </Link>
          <p className="font-body text-body-md text-dark-on-surface-variant text-pretty max-w-sm">
            Statistical football predictions, match analysis and a public track record, built on a Poisson and Dixon-Coles goals model
            that learns from every result.
          </p>
        </div>

        <Column title="Quick Links">
          <Item href="/">Home</Item>
          {DATE_PAGES.map((d) => <Item key={d.slug} href={`/${d.slug}`}>Football Predictions {d.name}</Item>)}
          <Item href="/about">About Us</Item>
          <Item href="/advertise">Advertise With Us</Item>
          <Item href="/plans">Pro Plans</Item>
          <Item href="/history">Track Record</Item>
          <Item href="/ai">AI Assistant</Item>
        </Column>

        <Column title="Other languages">
          {LANGS.map((l) => <Item key={l} href={intlPath(l, 'hub')} hrefLang={DICTS[l].hreflang} lang={DICTS[l].htmlLang}>{DICTS[l].langName}</Item>)}
        </Column>

        <Column title="Legal Links">
          {LEGAL_PAGES.filter((p) => p.slug !== 'about' && p.slug !== 'advertise').map((p) => <Item key={p.slug} href={`/${p.slug}`}>{p.title}</Item>)}
        </Column>

        <Column title="Predictions by Day">
          {DAYS_MON_FIRST.map((d) => <Item key={d.slug} href={`/${d.slug}`}>{d.name} Predictions</Item>)}
        </Column>

        <Column title="Predictions by League">
          {LEAGUE_PAGES.map((l) => <Item key={l.slug} href={`/${l.slug}`}>{l.name} Predictions</Item>)}
        </Column>

        <Column title="Popular Markets">
          <Item href={`/${ACCA_PAGE.slug}`}>{ACCA_PAGE.name}</Item>
          {MARKET_PAGES.map((m) => <Item key={m.slug} href={`/${m.slug}`}>{m.alias ? `${m.alias} Tips` : `${m.name} Predictions`}</Item>)}
        </Column>
      </div>

      {contact && (
        <nav aria-label="Reach us" className="flex flex-col gap-gutter-sm">
          <h2 className={HEAD}>Reach Us</h2>
          <ul className="flex flex-wrap gap-x-gutter-xl gap-y-gutter-xs">
            {CONTACT.facebook && <Ext href={CONTACT.facebook}>Facebook</Ext>}
            {CONTACT.whatsapp && <Ext href={CONTACT.whatsapp}>WhatsApp</Ext>}
            {CONTACT.telegram && <Ext href={CONTACT.telegram}>Telegram</Ext>}
            {CONTACT.x && <Ext href={CONTACT.x}>Follow us on X</Ext>}
            {CONTACT.email && <li><a href={`mailto:${CONTACT.email}`} className={LINK} title={CONTACT.email}>Support</a></li>}
          </ul>
        </nav>
      )}

      <div role="note" aria-label="Age and responsible gambling notice"
        className="rounded-lg border border-dark-primary/40 bg-dark-primary-container/30 p-gutter-md flex items-start gap-gutter-md">
        <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-full border-2 border-dark-primary text-dark-primary flex items-center justify-center font-headline text-label-lg">18+</span>
        <div className="flex flex-col gap-gutter-xs">
          <p className="font-headline text-label-lg text-dark-on-surface">You must be 18 or over. Gambling can be addictive: play responsibly.</p>
          <p className="font-body text-body-sm text-dark-on-surface-variant text-pretty">
            {SITE.name} does not accept bets or operate any gambling service. Predictions are statistical estimates, never guaranteed outcomes, and betting
            involves risk, so never stake more than you can afford to lose. If gambling is a problem for you or someone you know, free confidential help is
            available: see <Link href="/responsible-gambling" className="text-dark-primary hover:underline">Responsible Gambling</Link>.
          </p>
        </div>
      </div>

      <div className="border-t border-dark-outline pt-gutter-lg flex flex-col gap-gutter-sm">
        <p className="font-body text-body-sm text-dark-on-surface-variant">
          © {new Date().getUTCFullYear()} {SITE.name}. Every settled tip, win or loss, stays in the <Link href="/history" className="text-dark-primary hover:underline">track record</Link>.
        </p>
        <CookieSettingsButton className="w-fit font-body text-body-sm text-dark-on-surface-variant hover:text-dark-primary transition-colors" />
      </div>
    </footer>
  );
}
