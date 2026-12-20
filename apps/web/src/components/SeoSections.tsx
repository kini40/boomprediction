import Link from 'next/link';
import { FaqItem } from './FaqItem';
import { ACCA_PAGE, DATE_PAGES, DAYS_MON_FIRST, LEAGUE_PAGES, MARKET_PAGES, SITE } from '@/lib/site';

/** JSON-LD for search engines. `<` is escaped so page text can never close the script tag. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}

const H2 = 'font-headline text-headline-lg-mobile lg:text-headline-lg text-dark-on-surface text-balance';
const H3 = 'font-headline text-title-md text-dark-on-surface';
const P = 'font-body text-body-md text-dark-on-surface-variant text-pretty';
const A = 'text-dark-primary underline-offset-2 hover:underline';

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-gutter-sm">
      <h3 className={H3}>{title}</h3>
      {children}
    </section>
  );
}

/**
 * The long-form text under the league tables and top scorers. Written for people first: each heading is a phrase people
 * search for, and every claim is something the app really does.
 */
export function SeoArticle({ className = '' }: { className?: string }) {
  return (
    <article aria-labelledby="seo-heading" className={`flex flex-col gap-gutter-xl rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg lg:p-gutter-xl ${className}`}>
      <header className="flex flex-col gap-gutter-md">
        <h2 id="seo-heading" className={H2}>Football Predictions Built for Matchday</h2>
        <p className={P}>
          {SITE.name} is a football prediction site that does the homework before kickoff. Every day our model works through fixtures from
          the biggest leagues to the lower divisions and publishes one tip per match: the market it rates strongest, how confident it is, and
          how that compares with the bookmakers&apos; price when one is available.
        </p>
        <p className={P}>
          No hunches, no tipsters, no hype. The same numbers drive every pick, each match gets its own page with form, head-to-head and a short
          preview, and every result lands in our public <Link href="/history" className={A}>track record</Link>, the losses as well as the wins.
        </p>
      </header>

      <Block title="Pick Your Market">
        <p className={P}>
          Match result (1X2), double chance, goals lines from over 1.5 to under 3.5, and both teams to score: each market has its own page
          with the day&apos;s strongest calls, so you can go straight to the bet type you play.
        </p>
        <ul className="flex flex-wrap gap-gutter-xs">
          <li><Link href={`/${ACCA_PAGE.slug}`} className="inline-block rounded-sm border border-dark-outline bg-dark-surface px-gutter-md py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">Accumulator tips</Link></li>
          {MARKET_PAGES.map((m) => (
            <li key={m.slug}><Link href={`/${m.slug}`} className="inline-block rounded-sm border border-dark-outline bg-dark-surface px-gutter-md py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">{m.alias ? `${m.alias} tips` : `${m.name} predictions`}</Link></li>
          ))}
        </ul>
      </Block>

      <Block title="Weekend Accas">
        <p className={P}>
          Each weekend the model builds a short accumulator, a double or a treble, from its highest-rated picks, and shows the combined odds next
          to the chance that every leg comes in. See this week&apos;s <Link href={`/${ACCA_PAGE.slug}`} className={A}>football accumulator tips</Link>,
          and why we keep them short.
        </p>
      </Block>

      <Block title="Today, Tomorrow and the Week Ahead">
        <p className={P}>
          The home page opens on today&apos;s football predictions, grouped by competition. Planning ahead? Jump to tomorrow or any day of the week:
        </p>
        <ul className="flex flex-wrap gap-gutter-xs">
          {DATE_PAGES.map((d) => (
            <li key={d.slug}><Link href={`/${d.slug}`} className="inline-block rounded-sm border border-dark-outline bg-dark-surface px-gutter-md py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">Football predictions {d.name.toLowerCase()}</Link></li>
          ))}
          {DAYS_MON_FIRST.map((d) => (
            <li key={d.slug}><Link href={`/${d.slug}`} className="inline-block rounded-sm border border-dark-outline bg-dark-surface px-gutter-md py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">{d.name} predictions</Link></li>
          ))}
        </ul>
      </Block>

      <Block title="League by League">
        <p className={P}>
          Every major competition has a home of its own, with this week&apos;s fixtures and picks, the live table and the top scorers:
        </p>
        <ul className="flex flex-wrap gap-gutter-xs">
          {LEAGUE_PAGES.map((l) => (
            <li key={l.slug}><Link href={`/${l.slug}`} className="inline-block rounded-sm border border-dark-outline bg-dark-surface px-gutter-md py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">{l.name} predictions</Link></li>
          ))}
        </ul>
      </Block>

      <Block title="Inside Every Match Page">
        <p className={P}>
          Open any fixture and you get the full picture: the model&apos;s probability for each market, both teams&apos; recent results, their
          head-to-head, line-ups once they are announced, live stats during the game and a written preview, with the bookmakers&apos; prices
          alongside. The point is to show why a pick is rated the way it is, not just what it is.
        </p>
      </Block>

      <Block title="The Model Behind the Picks">
        <p className={P}>
          Every {SITE.name} prediction starts with goals. The model rates each team&apos;s attack and defence against the rest of its league,
          giving recent matches more weight than old ones, and adds the home advantage of that competition. The result is an expected-goals
          figure for each side.
        </p>
        <p className={P}>
          Those figures feed a Poisson scoreline model with a Dixon-Coles correction for tight, low-scoring games (0-0, 1-0, 1-1). Every market
          is read from the same grid of scorelines, so the result, goals and BTTS numbers always agree with each other. Each market&apos;s
          probabilities are then calibrated against past results, so a 70% pick really has come in about 70% of the time.
        </p>
        <ul className="list-disc pl-6 flex flex-col gap-gutter-xs font-body text-body-md text-dark-on-surface-variant">
          <li>Attack and defence ratings for both teams, weighted towards recent form</li>
          <li>Home advantage measured per competition</li>
          <li>Typical goal totals, clean sheets and blanks for each side</li>
          <li>Bookmaker prices set against the model&apos;s probability</li>
          <li>Retrained every night on the latest results</li>
        </ul>
      </Block>

      <Block title="Straight Talk on Accuracy">
        <p className={P}>
          We keep score. Every settled pick goes into the <Link href="/history" className={A}>track record</Link> as a win or a loss, and the
          30-day accuracy is shown live in the app. Nightly retraining only touches matches that have not kicked off, so finished tips are
          never rewritten.
        </p>
        <p className={P}>
          The confidence figure is a probability, not a promise: a 75% pick should still lose about one game in four. No prediction site can
          guarantee profit. Singles on strong picks beat long accumulators, and you should only stake what you can afford to lose.
        </p>
      </Block>

      <Block title="Free to Use">
        <p className={P}>
          Daily predictions, form guides, head-to-head records, league tables and top scorers are free with a free account.
          {' '}<Link href="/plans" className={A}>{SITE.name} Pro</Link> adds extras like unlimited AI match questions and the full verified pick
          history. We don&apos;t take bets or hold money, and the site is for adults aged 18 and over.
        </p>
      </Block>
    </article>
  );
}

export const FAQS: { q: string; a: string }[] = [
  { q: `What is ${SITE.name}?`,
    a: `${SITE.name} is a football prediction and stats site. Every day it publishes one model-rated tip per match for leagues and cups worldwide, with a confidence rating, a bookmaker comparison and the form, head-to-head, tables and top scorers behind it. Every settled tip stays in a public track record.` },
  { q: `Is ${SITE.name} free?`,
    a: `Yes. Sign up for free and read every daily prediction, form guide, head-to-head record, league table and top scorer list. ${SITE.name} Pro is optional and adds extras such as unlimited AI match questions and the full verified pick history.` },
  { q: `How are the predictions made?`,
    a: `By our own statistical model. It rates every team's attack and defence within its league, weights recent games more heavily, adds home advantage, and builds a grid of likely scorelines using a Poisson model with a Dixon-Coles correction. Every market is read from that grid, then calibrated against past results.` },
  { q: `How accurate are the predictions?`,
    a: `It depends on the market and the match, so we show the receipts: every settled pick is logged as a win or a loss in the track record, and the 30-day accuracy is live in the app. Confidence is a probability, so a 75% pick is still expected to lose about one time in four.` },
  { q: `Can these tips guarantee a win?`,
    a: `No, and nobody honest will tell you otherwise. Lean towards high-probability picks, prefer singles to long accumulators, check the match page before you decide, and only stake what you can afford to lose.` },
  { q: `When do predictions go up?`,
    a: `Picks for the coming days are published in advance and refreshed as results and line-ups come in. Every night the model retrains on the latest scores and re-rates any match that has not kicked off yet.` },
  { q: `What does over 2.5 goals mean?`,
    a: `Over 2.5 goals wins when the match has three or more goals, such as 2-1 or 3-0. Under 2.5 wins with two goals or fewer, such as 1-1 or 1-0. The half goal means there is never a push.` },
  { q: `What is BTTS?`,
    a: `Both teams to score (BTTS, or GG) wins when each side scores at least once, whatever the result: 1-1, 2-1 and 3-2 all win, while 1-0 and 0-0 lose. Every match page shows the model's probability for it.` },
  { q: `What is double chance?`,
    a: `Double chance covers two of the three results in one bet: home or draw (1X), away or draw (X2), or home or away (12). Two outcomes win, so it is safer than picking the result, and the odds are shorter.` },
  { q: `Where are today's football tips?`,
    a: `Right on the home page, grouped by league with the strongest picks on top. Each weekday and each market (1X2, over 2.5, BTTS, double chance and more) also has its own page.` },
  { q: `Do you post accumulator tips?`,
    a: `Yes. Every weekend ${SITE.name} builds a double or treble for Saturday and Sunday on the accumulator tips page, with the odds of each leg and the model's chance that all of them land. An acca loses if any leg loses, so we keep them short.` },
  { q: `Are these AI predictions?`,
    a: `The picks come from a statistical model, not a chatbot, and every match is rated the same way. ${SITE.name} also has an AI assistant that explains matches, answers questions and, for Pro members, builds accumulators from the model's picks.` },
  { q: `Which leagues and markets do you cover?`,
    a: `Leagues and cups worldwide, including the Premier League, La Liga, Serie A, Bundesliga, Ligue 1, the Champions League and the Europa League. Markets: 1X2, double chance, over 1.5, 2.5 and 3.5 goals, under 2.5 and 3.5 goals, and both teams to score.` },
  { q: `Is ${SITE.name} safe?`,
    a: `${SITE.name} is a predictions and stats site only: it doesn't take bets, hold funds or charge to read the free predictions. You must be 18 or over. Bet only with money you can afford to lose, and if gambling stops being fun, stop and get help.` },
];
export function FaqSection({ className = '' }: { className?: string }) {
  return (
    <section aria-labelledby="faq-heading" className={`flex flex-col gap-gutter-md ${className}`}>
      <JsonLd data={{
        '@context': 'https://schema.org', '@type': 'FAQPage',
        mainEntity: FAQS.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
      }} />
      <h2 id="faq-heading" className={H2}>Frequently asked questions</h2>
      <div className="flex flex-col gap-gutter-sm">
        {FAQS.map((f, i) => (
          <FaqItem key={f.q}>
            <summary className="flex items-center justify-between gap-gutter-md cursor-pointer list-none px-gutter-lg py-gutter-md font-headline text-body-md text-dark-on-surface [&::-webkit-details-marker]:hidden">
              <span><span className="font-label text-label-sm text-dark-primary tabular-nums mr-gutter-sm">{String(i + 1).padStart(2, '0')}</span>{f.q}</span>
              <span aria-hidden="true" className="shrink-0 text-dark-on-surface-variant transition-transform group-open:rotate-45 text-title-md leading-none">+</span>
            </summary>
            <p className={`${P} px-gutter-lg pb-gutter-lg`}>{f.a}</p>
          </FaqItem>
        ))}
      </div>
    </section>
  );
}
