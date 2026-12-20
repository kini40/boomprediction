import type { Metadata } from 'next';
import Link from 'next/link';
import { JsonLd } from '@/components/SeoSections';
import { TrebleCards } from '@/components/TrebleCards';
import { alternatesFor, DICTS, intlPath, keyForSlug, leagueSlugFor, PAGE_KEYS, type Dict, type Lang, type PageKey } from '@/lib/i18n';
import { clock, dayLabel, shortDay, zonedDay } from '@/lib/i18n/time';
import { matchPath } from '@/lib/matchPath';
import { publicGet } from '@/lib/publicApi';
import { fitTitle, SITE } from '@/lib/site';
import type { Match, StandingRow } from '@/lib/types';
import { IntlShell } from './IntlShell';

const H1 = 'font-display text-display-lg-mobile lg:text-display-lg text-dark-on-surface text-balance';
const H2 = 'font-headline text-title-md text-dark-on-surface';
const P = 'font-body text-body-md text-dark-on-surface-variant text-pretty';
const DAY_MS = 86_400_000;

/** The addresses a language's section answers to, apart from the hub. */
export const intlParams = (lang: Lang) => PAGE_KEYS.filter((k) => k !== 'hub').map((k) => ({ slug: DICTS[lang].pages[k].slug }));

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

/** '' is the hub. */
export function intlMetadata(lang: Lang, slug: string): Metadata {
  const key: PageKey | undefined = slug === '' ? 'hub' : keyForSlug(lang, slug);
  if (!key) return {};
  const d = DICTS[lang], p = d.pages[key], path = intlPath(lang, key);
  const title = fitTitle(...p.titles);
  return {
    title, description: p.description,
    alternates: { canonical: path, languages: alternatesFor(lang, key) },
    openGraph: { title, description: p.description, url: path, type: 'website', locale: d.locale.replace('-', '_') },
  };
}

interface Row { match: Match; label: string; confidence: number }
const toRows = (d: Dict, items: Match[] | undefined): Row[] =>
  (items ?? []).filter((m) => m.tip).map((m) => ({ match: m, label: d.markets[m.tip!.market] ?? m.tip!.label, confidence: m.tip!.confidence }));

function Rows({ d, rows, withDate, empty }: { d: Dict; rows: Row[]; withDate?: boolean; empty: string }) {
  if (!rows.length) {
    return <p className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg font-body text-body-md text-dark-on-surface-variant">{empty}</p>;
  }
  return (
    <ol className="flex flex-col gap-gutter-sm">
      {rows.map(({ match: m, label, confidence }) => (
        <li key={m.id} className="rounded-lg bg-dark-surface-container border border-dark-outline px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md">
          <div className="min-w-0">
            <p className="font-label text-label-sm text-dark-on-surface-variant truncate">
              {m.league.name} · {withDate ? `${shortDay(m.kickoffAt, d.locale, d.tz)}, ` : ''}{clock(m.kickoffAt, d.locale, d.tz)}
            </p>
            <Link href={matchPath(m)} hrefLang="en" title={d.ui.openMatch} className="font-headline text-body-md text-dark-on-surface hover:text-dark-primary">
              {m.home.name} - {m.away.name}
            </Link>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-label text-label-md text-dark-on-surface">{label}</p>
            <p className="font-label text-label-sm text-dark-primary tabular-nums">{fill(d.ui.confidence, { n: confidence })}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Blocks({ blocks }: { blocks: { h: string; p: string }[] }) {
  return <>{blocks.map((b) => (
    <section key={b.h} className="flex flex-col gap-gutter-sm">
      <h2 className={H2}>{b.h}</h2>
      <p className={P}>{b.p}</p>
    </section>
  ))}</>;
}

function Faq({ d }: { d: Dict }) {
  return (
    <section aria-labelledby="faq" className="flex flex-col gap-gutter-sm">
      <JsonLd data={{
        '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: d.htmlLang,
        mainEntity: d.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
      }} />
      <h2 id="faq" className={H2}>{d.ui.faq}</h2>
      <div className="flex flex-col gap-gutter-sm">
        {d.faq.map((f) => (
          <details key={f.q} className="group rounded-lg bg-dark-surface-container border border-dark-outline open:border-dark-primary">
            <summary className="flex items-center justify-between gap-gutter-md cursor-pointer list-none px-gutter-lg py-gutter-md font-headline text-body-md text-dark-on-surface">
              <span>{f.q}</span>
              <span aria-hidden="true" className="shrink-0 text-dark-on-surface-variant text-title-md leading-none transition-transform group-open:rotate-45">+</span>
            </summary>
            <p className={`${P} px-gutter-lg pb-gutter-lg`}>{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function More({ lang, current }: { lang: Lang; current: PageKey }) {
  const d = DICTS[lang];
  const keys = PAGE_KEYS.filter((k) => k !== current);
  return (
    <nav aria-label={d.ui.more} className="flex flex-col gap-gutter-sm">
      <h2 className={H2}>{d.ui.more}</h2>
      <ul className="flex flex-wrap gap-gutter-xs">
        {keys.map((k) => (
          <li key={k}>
            <Link href={intlPath(lang, k)} className="inline-block rounded-full border border-dark-outline bg-dark-surface-container px-gutter-md py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">
              {d.pages[k].h1}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const matchesUrl = (from: string, to: string, extra = '') =>
  `/matches?sport=football&status=upcoming,live&limit=${extra ? 60 : 80}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${extra}`;

export async function IntlPage({ lang, pageKey }: { lang: Lang; pageKey: PageKey }) {
  const d = DICTS[lang], page = d.pages[pageKey];
  const now = new Date();
  const path = intlPath(lang, pageKey);

  let body: React.ReactNode;
  if (pageKey === 'today' || pageKey === 'tomorrow') {
    const when = zonedDay(now, pageKey === 'today' ? 0 : 1, d.tz);
    const data = await publicGet<{ items: Match[] }>(`${matchesUrl(when.from, when.to)}&order=picks`);
    body = (
      <>
        <header className="flex flex-col gap-gutter-sm">
          <h1 className={H1}>{page.h1}</h1>
          <p className="font-label text-label-md text-dark-primary">{dayLabel(when.from, d.locale, d.tz)} · {d.ui.tzNote}</p>
          {page.intro.map((t) => <p key={t} className={P}>{t}</p>)}
        </header>
        <Rows d={d} rows={toRows(d, data?.items)} empty={d.ui.empty} />
        <section className="flex flex-col gap-gutter-sm"><h2 className={H2}>{d.ui.howTo.h}</h2><p className={P}>{d.ui.howTo.p}</p></section>
      </>
    );
  } else if (pageKey === 'league' || pageKey === 'ucl' || pageKey === 'uel') {
    const slug = leagueSlugFor(lang, pageKey)!;
    const to = new Date(now.getTime() + 7 * DAY_MS);
    const [matches, standings] = await Promise.all([
      publicGet<{ items: Match[] }>(`${matchesUrl(now.toISOString(), to.toISOString(), `&league=${slug}`)}&order=picks`),
      pageKey === 'league' ? publicGet<{ items: StandingRow[] }>(`/leagues/${slug}/standings`) : Promise.resolve(null),
    ]);
    const name = pageKey === 'league' ? d.leagueName : d.cups[pageKey];
    body = (
      <>
        <header className="flex flex-col gap-gutter-sm">
          <h1 className={H1}>{page.h1}</h1>
          {page.intro.map((t) => <p key={t} className={P}>{t}</p>)}
        </header>
        <section className="flex flex-col gap-gutter-sm">
          <h2 className={H2}>{d.ui.weekMatches}</h2>
          <p className="font-label text-label-sm text-dark-on-surface-variant">{d.ui.tzNote}</p>
          <Rows d={d} withDate rows={toRows(d, matches?.items)} empty={fill(d.ui.emptyLeague, { league: name })} />
        </section>
        {standings && standings.items.length > 0 && (
          <section className="flex flex-col gap-gutter-sm">
            <h2 className={H2}>{d.ui.table} {d.leagueName}</h2>
            <div className="overflow-x-auto rounded-lg bg-dark-surface-container border border-dark-outline">
              <table className="w-full font-body text-body-md text-dark-on-surface-variant">
                <thead><tr className="text-left font-label text-label-sm text-dark-on-surface border-b border-dark-outline">
                  {d.ui.tableHead.map((h, i) => <th key={h} className={`px-gutter-sm py-2 ${i > 1 ? 'text-right' : ''}`}>{h}</th>)}
                </tr></thead>
                <tbody>{standings.items.map((r) => (
                  <tr key={r.club} className="border-b border-dark-outline-variant last:border-0">
                    <td className="px-gutter-sm py-1.5 tabular-nums">{r.position}</td><td className="px-gutter-sm py-1.5 text-dark-on-surface">{r.club}</td>
                    <td className="px-gutter-sm py-1.5 text-right tabular-nums">{r.played}</td><td className="px-gutter-sm py-1.5 text-right tabular-nums">{r.won}</td>
                    <td className="px-gutter-sm py-1.5 text-right tabular-nums">{r.drawn}</td><td className="px-gutter-sm py-1.5 text-right tabular-nums">{r.lost}</td>
                    <td className="px-gutter-sm py-1.5 text-right tabular-nums">{r.goalDiff}</td><td className="px-gutter-sm py-1.5 text-right tabular-nums text-dark-on-surface">{r.points}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          </section>
        )}
      </>
    );
  } else if (pageKey === 'acca') {
    body = (
      <>
        <header className="flex flex-col gap-gutter-sm">
          <h1 className={H1}>{page.h1}</h1>
          {page.intro.map((t) => <p key={t} className={P}>{t}</p>)}
        </header>
        <TrebleCards variant="section" dict={d.treble} />
        <p className={`${P} rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg`}>{d.ui.cardsNote}</p>
        <Blocks blocks={d.accaBlocks} />
      </>
    );
  } else {
    // The hub: the strongest picks of the next few days, then the explanations and the questions people ask.
    const from = zonedDay(now, 0, d.tz).from, to = zonedDay(now, 2, d.tz).to;
    const data = await publicGet<{ items: Match[] }>(`${matchesUrl(from, to)}&order=picks`);
    body = (
      <>
        <header className="flex flex-col gap-gutter-sm">
          <h1 className={H1}>{page.h1}</h1>
          {page.intro.map((t) => <p key={t} className={P}>{t}</p>)}
        </header>
        <section className="flex flex-col gap-gutter-sm">
          <h2 className={H2}>{d.ui.strongest}</h2>
          <p className="font-label text-label-sm text-dark-on-surface-variant">{d.ui.tzNote}</p>
          <Rows d={d} withDate rows={toRows(d, data?.items).slice(0, 12)} empty={d.ui.empty} />
        </section>
        <Blocks blocks={d.hubBlocks} />
        <Faq d={d} />
      </>
    );
  }

  return (
    <IntlShell lang={lang} pageKey={pageKey}>
      <JsonLd data={{
        '@context': 'https://schema.org', '@type': 'BreadcrumbList', inLanguage: d.htmlLang,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE.name, item: `${SITE.url}/${lang}` },
          ...(pageKey === 'hub' ? [] : [{ '@type': 'ListItem', position: 2, name: page.h1, item: `${SITE.url}${path}` }]),
        ],
      }} />
      {body}
      <More lang={lang} current={pageKey} />
    </IntlShell>
  );
}
