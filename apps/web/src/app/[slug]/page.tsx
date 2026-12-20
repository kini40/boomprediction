import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PublicShell } from '@/components/PublicShell';
import { JsonLd } from '@/components/SeoSections';
import { TrebleCards } from '@/components/TrebleCards';
import { englishAlternates } from '@/lib/i18n';
import { LEGAL } from '@/lib/legal';
import { publicGet } from '@/lib/publicApi';
import { ACCA_PAGE, accaTitle, DATE_PAGES, dateTitle, DAY_PAGES, DAYS_MON_FIRST, LEAGUE_PAGES, fitTitle, LEGAL_PAGES, MARKET_PAGES, marketTitle, nextWeekday, SITE, type DatePage, type DayPage, type LeaguePage, type MarketPage } from '@/lib/site';
import type { Match, ScorerRow, StandingRow } from '@/lib/types';
import { matchPath } from '@/lib/matchPath';

/** Only the addresses below exist; anything else is a normal 404. Pages refresh every five minutes. */
export const dynamicParams = false;
export const revalidate = 300;
export function generateStaticParams() {
  return [...DATE_PAGES, ...LEAGUE_PAGES, ...DAY_PAGES, ...MARKET_PAGES, ...LEGAL_PAGES, ACCA_PAGE].map((p) => ({ slug: p.slug }));
}

type Params = { params: Promise<{ slug: string }> };
const find = (slug: string) => ({
  day: DAY_PAGES.find((d) => d.slug === slug), market: MARKET_PAGES.find((m) => m.slug === slug), legal: LEGAL[slug],
  date: DATE_PAGES.find((d) => d.slug === slug), league: LEAGUE_PAGES.find((l) => l.slug === slug),
  acca: slug === ACCA_PAGE.slug,
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const { day, market, legal, date, league, acca } = find(slug);
  let title: string, description: string;
  if (date) {
    title = dateTitle(date.name);
    description = `Free football tips and predictions ${date.name.toLowerCase()}: the day’s best betting tips and soccer predictions ranked by confidence, from an accurate statistical model.`;
  } else if (acca) {
    title = accaTitle();
    description = 'Free football accumulator tips: weekend trebles and doubles built from our model’s top picks, with the odds and the chance that every leg wins.';
  } else if (league) {
    title = fitTitle(`${league.name} Predictions Today & Betting Tips`, `${league.name} Predictions & Betting Tips`, `${league.name} Predictions & Tips`, `${league.name} Predictions`);
    description = `Free ${league.name} predictions and betting tips: this week’s fixtures with result, goals and BTTS picks, plus the live table and top scorers.`;
  } else if (day) {
    title = fitTitle(`${day.name} Football Predictions & Betting Tips`, `${day.name} Football Predictions & Tips`, `${day.name} Football Predictions`);
    description = `Free ${day.name} football predictions and betting tips: the most likely results, goals and BTTS picks for the day’s matches, each with a confidence rating.`;
  } else if (market) {
    title = marketTitle(market);
    description = `Today’s best ${market.alias ? `${market.alias} (${market.name.toLowerCase()})` : market.name} football tips and predictions, ranked by confidence. Free, accurate tips from a Poisson and Dixon-Coles model.`;
  } else if (legal) {
    title = legal.title; description = legal.description;
  } else return {};
  // A title that already carries the brand (the About page) must not get the brand suffix twice.
  const shown = title.includes(SITE.name) ? { absolute: title } : title;
  const languages = englishAlternates(slug);
  return { title: shown, description, alternates: { canonical: `/${slug}`, ...(languages ? { languages } : {}) }, openGraph: { title, description, url: `/${slug}`, type: 'website' } };
}

const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

interface Row { match: Match; label: string; confidence: number }

function PredictionList({ rows, withDate, empty = 'Predictions for this page are being prepared. Please check back shortly.' }: { rows: Row[]; withDate?: boolean; empty?: string }) {
  if (!rows.length) {
    return <p className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg font-body text-body-md text-dark-on-surface-variant">{empty}</p>;
  }
  return (
    <ol className="flex flex-col gap-gutter-sm">
      {rows.map(({ match: m, label, confidence }) => (
        <li key={m.id} className="rounded-lg bg-dark-surface-container border border-dark-outline px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md">
          <div className="min-w-0">
            <p className="font-label text-label-sm text-dark-on-surface-variant truncate">
              {m.league.name} · {withDate ? `${fmtDay(m.kickoffAt)}, ` : ''}{fmtTime(m.kickoffAt)} UTC
            </p>
            <Link href={matchPath(m)} className="font-headline text-body-md text-dark-on-surface hover:text-dark-primary">
              {m.home.name} vs {m.away.name}
            </Link>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-label text-label-md text-dark-on-surface">{label}</p>
            <p className="font-label text-label-sm text-dark-primary tabular-nums">{confidence}% confidence</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

const DAY_MS = 86_400_000;
const utcDay = (offset: number) => {
  const n = new Date(), from = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) + offset * DAY_MS);
  return { from: from.toISOString(), to: new Date(from.getTime() + DAY_MS).toISOString(),
    label: from.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) };
};

async function DateContent({ page }: { page: DatePage }) {
  const when = utcDay(page.offset);
  const data = await publicGet<{ items: Match[] }>(
    `/matches?sport=football&order=picks&limit=80&from=${encodeURIComponent(when.from)}&to=${encodeURIComponent(when.to)}`);
  const rows: Row[] = (data?.items ?? []).filter((m) => m.tip).map((m) => ({ match: m, label: m.tip!.label, confidence: m.tip!.confidence }));
  const word = page.name.toLowerCase();
  return (
    <>
      <header className="flex flex-col gap-gutter-sm">
        <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-dark-on-surface text-balance">Football Tips &amp; Predictions {page.name}</h1>
        <p className="font-label text-label-md text-dark-primary">{when.label}</p>
        <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">
          Free football predictions and betting tips for {word}: soccer predictions for the day’s matches, strongest first. Every pick shows the
          market the model rates highest for that match, such as the result, over 2.5 goals, both teams to score or double chance, with a
          confidence rating from our accurate Poisson and Dixon-Coles statistical model.
        </p>
      </header>
      <PredictionList rows={rows} />
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-title-md text-dark-on-surface">How to use {word}’s football tips</h2>
        <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">
          A higher confidence means the model rates that outcome as more likely; it is never a guarantee. Open a match for both teams’ recent form,
          head-to-head record and latest results, prefer single bets to big accumulators, and never stake more than you can afford to lose.
        </p>
      </section>
    </>
  );
}

const table = 'w-full font-body text-body-md text-dark-on-surface-variant';
async function LeagueContent({ league }: { league: LeaguePage }) {
  const now = new Date(), to = new Date(now.getTime() + 7 * DAY_MS);
  const [matches, standings, scorers] = await Promise.all([
    publicGet<{ items: Match[] }>(`/matches?sport=football&league=${league.leagueSlug}&status=upcoming,live&limit=60&from=${encodeURIComponent(now.toISOString())}&to=${encodeURIComponent(to.toISOString())}`),
    publicGet<{ items: StandingRow[] }>(`/leagues/${league.leagueSlug}/standings`),
    publicGet<{ items: ScorerRow[] }>(`/leagues/${league.leagueSlug}/scorers`),
  ]);
  const rows: Row[] = (matches?.items ?? []).filter((m) => m.tip).map((m) => ({ match: m, label: m.tip!.label, confidence: m.tip!.confidence }));
  return (
    <>
      <header className="flex flex-col gap-gutter-sm">
        <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-dark-on-surface text-balance">{league.name} Predictions Today</h1>
        <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">{league.about}</p>
        <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">
          Below are this week’s {league.name} betting tips: free football predictions for every fixture in the next seven days, each with a confidence rating.
        </p>
      </header>
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-title-md text-dark-on-surface">{league.name} predictions this week</h2>
        <PredictionList rows={rows} withDate
          empty={`There are no ${league.name} fixtures with predictions in the next seven days, which is normal during a break in the calendar. Predictions appear here as soon as matches are scheduled.`} />
      </section>
      {standings && standings.items.length > 0 && (
        <section className="flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-title-md text-dark-on-surface">{league.name} table</h2>
          <div className="overflow-x-auto rounded-lg bg-dark-surface-container border border-dark-outline">
            <table className={table}>
              <thead><tr className="text-left font-label text-label-sm text-dark-on-surface border-b border-dark-outline">
                <th className="px-gutter-md py-2">#</th><th className="px-gutter-md py-2">Club</th>
                <th className="px-gutter-sm py-2 text-right">P</th><th className="px-gutter-sm py-2 text-right">W</th><th className="px-gutter-sm py-2 text-right">D</th>
                <th className="px-gutter-sm py-2 text-right">L</th><th className="px-gutter-sm py-2 text-right">GD</th><th className="px-gutter-md py-2 text-right">Pts</th>
              </tr></thead>
              <tbody>{standings.items.map((r) => (
                <tr key={r.club} className="border-b border-dark-outline-variant last:border-0">
                  <td className="px-gutter-md py-1.5 tabular-nums">{r.position}</td><td className="px-gutter-md py-1.5 text-dark-on-surface">{r.club}</td>
                  <td className="px-gutter-sm py-1.5 text-right tabular-nums">{r.played}</td><td className="px-gutter-sm py-1.5 text-right tabular-nums">{r.won}</td>
                  <td className="px-gutter-sm py-1.5 text-right tabular-nums">{r.drawn}</td><td className="px-gutter-sm py-1.5 text-right tabular-nums">{r.lost}</td>
                  <td className="px-gutter-sm py-1.5 text-right tabular-nums">{r.goalDiff}</td><td className="px-gutter-md py-1.5 text-right tabular-nums text-dark-on-surface">{r.points}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </section>
      )}
      {scorers && scorers.items.length > 0 && (
        <section className="flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-title-md text-dark-on-surface">{league.name} top scorers</h2>
          <ol className="rounded-lg bg-dark-surface-container border border-dark-outline divide-y divide-dark-outline-variant">
            {scorers.items.slice(0, 10).map((r) => (
              <li key={`${r.player}-${r.club}`} className="px-gutter-lg py-2 flex items-center justify-between gap-gutter-md font-body text-body-md">
                <span className="text-dark-on-surface-variant"><span className="tabular-nums mr-gutter-sm">{r.position}.</span><span className="text-dark-on-surface">{r.player}</span> · {r.club}</span>
                <span className="tabular-nums text-dark-primary">{r.goals} goals</span>
              </li>))}
          </ol>
        </section>
      )}
    </>
  );
}

async function DayContent({ day }: { day: DayPage }) {
  const when = nextWeekday(day.weekday);
  const data = await publicGet<{ items: Match[] }>(
    `/matches?sport=football&order=picks&limit=60&from=${encodeURIComponent(when.from)}&to=${encodeURIComponent(when.to)}`);
  const rows: Row[] = (data?.items ?? []).filter((m) => m.tip).map((m) => ({ match: m, label: m.tip!.label, confidence: m.tip!.confidence }));
  return (
    <>
      <header className="flex flex-col gap-gutter-sm">
        <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-dark-on-surface text-balance">{day.name} Football Predictions</h1>
        <p className="font-label text-label-md text-dark-primary">{when.isToday ? 'Today · ' : ''}{when.label}</p>
        <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">
          Free {day.name} football predictions and betting tips for {when.label}: today’s football tips, soccer predictions and goals picks in one place.
          Each pick shows the market the model rates highest for that match and how confident it is, from our accurate Poisson and Dixon-Coles
          statistical model. The strongest picks come first.
        </p>
      </header>
      <PredictionList rows={rows} />
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-title-md text-dark-on-surface">How to use {day.name}’s football tips</h2>
        <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">
          A higher confidence means the model rates that outcome as more likely, not that it is certain; a 75% pick is still expected to lose about once in four.
          Open a match to see both teams’ recent form, head-to-head record and latest results before you decide, favour single bets over big
          accumulators, and never stake more than you can afford to lose.
        </p>
      </section>
    </>
  );
}

const accaP = 'font-body text-body-md text-dark-on-surface-variant text-pretty';
function AccaContent() {
  return (
    <>
      <header className="flex flex-col gap-gutter-sm">
        <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-dark-on-surface text-balance">Football Accumulator Tips</h1>
        <p className={accaP}>
          Free football accumulator tips, also called acca tips: weekend trebles and doubles built from the matches our statistical model rates
          highest. Each card shows the combined odds, every leg’s price and confidence, and the model’s chance that all the legs win.
        </p>
      </header>
      <TrebleCards variant="section" />
      <p className={`${accaP} rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg`}>
        Weekend cards appear about three days before kick-off, once bookmakers have published prices. If no card is showing above, nothing has
        qualified yet; we would rather show nothing than pad a card with weak picks.
      </p>
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-title-md text-dark-on-surface">How an accumulator works</h2>
        <p className={accaP}>
          An accumulator joins several selections into one bet. The odds of the legs multiply, so the payout grows quickly, but every leg has to win:
          one loss and the whole bet loses. Three legs at odds of 1.50 pay 3.38 in total, yet if each leg has a two in three chance, all three win only
          about 30% of the time. A double has two legs and a treble three; the more legs you add, the further the chance of winning falls.
        </p>
      </section>
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-title-md text-dark-on-surface">How we choose our accumulator tips</h2>
        <p className={accaP}>
          A card uses only picks the model rates at 60% or higher, at bookmaker prices of 1.40 or more, with one leg per match and every leg from the same kind of bet,
          such as over 1.5 goals or both teams to score. Cards are built from the model’s picks under those rules, and our editors can adjust or hide one.
          Prices are the best on offer when the card is made and they move, so check the price before you bet.
        </p>
      </section>
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-title-md text-dark-on-surface">Lower-risk legs</h2>
        <p className={accaP}>
          Short accumulators are far more likely to win than long ones, and singles are safer still. For safer legs look at{' '}
          <Link href="/over-1-5-goals-predictions" className="text-dark-primary hover:underline">over 1.5 goals</Link> and{' '}
          <Link href="/double-chance-predictions" className="text-dark-primary hover:underline">double chance</Link> tips, or open{' '}
          <Link href="/football-predictions-today" className="text-dark-primary hover:underline">today’s football tips</Link> and read the form behind each pick.
          No tip is a guarantee: bet only what you can afford to lose, 18+.
        </p>
      </section>
    </>
  );
}

async function MarketContent({ market }: { market: MarketPage }) {
  const now = new Date(), to = new Date(now.getTime() + 3 * 86_400_000);
  const data = await publicGet<{ items: Match[] }>(
    `/matches?sport=football&status=upcoming&limit=500&order=picks&from=${encodeURIComponent(now.toISOString())}&to=${encodeURIComponent(to.toISOString())}`);
  const rows: Row[] = [];
  for (const m of data?.items ?? []) {
    const best = m.markets.filter((x) => market.markets.includes(x.market)).sort((a, b) => b.confidence - a.confidence)[0];
    if (best) rows.push({ match: m, label: best.label, confidence: best.confidence });
  }
  rows.sort((a, b) => b.confidence - a.confidence);
  return (
    <>
      <header className="flex flex-col gap-gutter-sm">
        <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-dark-on-surface text-balance">{market.alias ? `${market.alias} Tips & ${market.name} Predictions Today` : `${market.name} Predictions Today`}</h1>
        <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">{market.about}</p>
        <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">
          Below are the next three days’ football tips: the matches where the model rates {market.name.toLowerCase()} most highly, strongest first.
          These {market.name.toLowerCase()} betting tips update as new results come in.
        </p>
      </header>
      <PredictionList rows={rows.slice(0, 40)} withDate />
    </>
  );
}

function Related({ slug }: { slug: string }) {
  const links = [
    { slug: ACCA_PAGE.slug, text: 'Football accumulator tips' },
    ...DATE_PAGES.map((d) => ({ slug: d.slug, text: `Football predictions ${d.name.toLowerCase()}` })),
    ...LEAGUE_PAGES.map((l) => ({ slug: l.slug, text: `${l.name} predictions` })),
    ...MARKET_PAGES.map((m) => ({ slug: m.slug, text: m.alias ? `${m.alias} tips` : `${m.name} predictions` })),
    ...DAYS_MON_FIRST.map((d) => ({ slug: d.slug, text: `${d.name} predictions` })),
  ].filter((l) => l.slug !== slug);
  return (
    <nav aria-label="More predictions" className="flex flex-col gap-gutter-sm">
      <h2 className="font-headline text-title-md text-dark-on-surface">More football predictions</h2>
      <ul className="flex flex-wrap gap-gutter-xs">
        {links.map((l) => <li key={l.slug}><Link href={`/${l.slug}`} className="inline-block rounded-full border border-dark-outline bg-dark-surface-container px-gutter-md py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">{l.text}</Link></li>)}
      </ul>
    </nav>
  );
}

export default async function SlugPage({ params }: Params) {
  const { slug } = await params;
  const { day, market, legal, date, league, acca } = find(slug);
  if (!day && !market && !legal && !date && !league && !acca) notFound();
  const crumb = acca ? ACCA_PAGE.name : date ? `Football predictions ${date.name.toLowerCase()}` : league ? `${league.name} predictions` : day ? `${day.name} predictions` : market ? `${market.name} predictions` : legal!.title;

  return (
    <PublicShell>
      <JsonLd data={{
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE.name, item: SITE.url },
          { '@type': 'ListItem', position: 2, name: crumb, item: `${SITE.url}/${slug}` },
        ],
      }} />
      {acca && <AccaContent />}
      {date && <DateContent page={date} />}
      {league && <LeagueContent league={league} />}
      {day && <DayContent day={day} />}
      {market && <MarketContent market={market} />}
      {legal && (
        <article className="flex flex-col gap-gutter-md font-body text-body-md text-dark-on-surface-variant text-pretty">
          <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-dark-on-surface text-balance">{legal.title}</h1>
          {legal.body}
        </article>
      )}
      {!legal && <Related slug={slug} />}
    </PublicShell>
  );
}
