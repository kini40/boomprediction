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
        <h2 id="seo-heading" className={H2}>Accurate Football Prediction Site</h2>
        <p className={P}>
          {SITE.name} publishes football (soccer) predictions and betting tips every day for matches in leagues and cups around the world. Each
          pick comes with a suggested betting market, a confidence rating and, where bookmakers publish a price, a comparison with the market.
          Every tip is produced by one statistical model, applied to every fixture the same way, so you can see how a match is likely to go before kickoff.
        </p>
        <p className={P}>
          The site is built to be read quickly and checked easily. Each fixture has its own page with the recent form of both teams,
          their head-to-head record, their latest results and a plain-language preview, and every settled tip is kept in the
          <Link href="/history" className={A}> track record</Link>, wins and losses alike.
        </p>
        <p className={P}>
          Many prediction sites over-promise. {SITE.name} tells you how strongly the model rates each pick and how the model has really
          done, because no football prediction site can promise a win.
        </p>
      </header>

      <Block title="Our Football Betting Tips & Prediction Services">
        <p className={P}>
          Our football tips cover the markets bettors use most: the full-time result (1X2), double chance, over 1.5, over 2.5 and over 3.5 goals,
          under 2.5 and under 3.5 goals, and both teams to score (GG/BTTS). Each market has its own page of the strongest betting tips:
        </p>
        <ul className="flex flex-wrap gap-gutter-xs">
          <li><Link href={`/${ACCA_PAGE.slug}`} className="inline-block rounded-full border border-dark-outline bg-dark-surface px-gutter-md py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">Accumulator tips</Link></li>
          {MARKET_PAGES.map((m) => (
            <li key={m.slug}><Link href={`/${m.slug}`} className="inline-block rounded-full border border-dark-outline bg-dark-surface px-gutter-md py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">{m.alias ? `${m.alias} tips` : `${m.name} predictions`}</Link></li>
          ))}
        </ul>
      </Block>

      <Block title="Football Accumulator Tips">
        <p className={P}>
          Looking for acca tips? Every weekend we publish a treble or a double built from the picks the model rates highest, with the combined odds and
          the chance that every leg wins. Read how our <Link href={`/${ACCA_PAGE.slug}`} className={A}>football accumulator tips</Link> are chosen,
          and why a short accumulator is far likelier to win than a long one.
        </p>
      </Block>

      <Block title="Football Predictions Today and Tomorrow">
        <p className={P}>
          Open the home page for football predictions today and tomorrow, grouped by competition: the Premier League, La Liga,
          Serie A, Bundesliga and Ligue 1, the Champions League, the Europa League and many smaller divisions across Europe, the Americas, Africa,
          Asia and Oceania. Looking for football tips today, or planning ahead? Start with today’s and tomorrow’s pages, or pick a weekday:
        </p>
        <ul className="flex flex-wrap gap-gutter-xs">
          {DATE_PAGES.map((d) => (
            <li key={d.slug}><Link href={`/${d.slug}`} className="inline-block rounded-full border border-dark-outline bg-dark-surface px-gutter-md py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">Football predictions {d.name.toLowerCase()}</Link></li>
          ))}
          {DAYS_MON_FIRST.map((d) => (
            <li key={d.slug}><Link href={`/${d.slug}`} className="inline-block rounded-full border border-dark-outline bg-dark-surface px-gutter-md py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">{d.name} predictions</Link></li>
          ))}
        </ul>
      </Block>

      <Block title="Football Predictions by League">
        <p className={P}>
          Follow your favourite competition with a page of its own: this week’s soccer predictions for every fixture, with the most likely result,
          goals and both-teams-to-score picks, plus the live league table and the top scorers.
        </p>
        <ul className="flex flex-wrap gap-gutter-xs">
          {LEAGUE_PAGES.map((l) => (
            <li key={l.slug}><Link href={`/${l.slug}`} className="inline-block rounded-full border border-dark-outline bg-dark-surface px-gutter-md py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">{l.name} predictions</Link></li>
          ))}
        </ul>
      </Block>

      <Block title="Football Match Predictions, Analysis and Statistics">
        <p className={P}>
          A good football match prediction shows its working. Every fixture on {SITE.name} has its own page with the model’s probability for each
          market, both teams’ recent form and results, their head-to-head record, the line-ups when they are announced, match statistics and a written
          preview, next to the bookmakers’ prices. Use the football match analysis to understand why a pick is rated the way it is, not only what it is.
        </p>
      </Block>

      <Block title="Mathematical Football Prediction">
        <p className={P}>
          Football has a lot of maths in it, and every {SITE.name} prediction comes from a statistical model, not a hunch. For each team the
          model measures how many goals it scores and concedes compared with the rest of its league, with results that are weeks old counting
          more than results from last season. That gives an expected-goals figure for both sides.
        </p>
        <p className={P}>
          A Poisson model turns those figures into a grid of likely scorelines, and a Dixon-Coles adjustment corrects it for the low-scoring
          results that plain Poisson maths gets wrong (0-0, 1-0, 0-1 and 1-1). Every market on the fixture, whether the result, a goals line or both teams to
          score, is read off that one grid, so the numbers never contradict each other.
        </p>
      </Block>

      <Block title="How We Forecast Football Predictions">
        <p className={P}>The model works through the same checklist for every upcoming match:</p>
        <ul className="list-disc pl-6 flex flex-col gap-gutter-xs font-body text-body-md text-dark-on-surface-variant">
          <li>Attack and defence strength of both teams in their own league, with extra weight on recent matches</li>
          <li>Home advantage, measured separately for each competition</li>
          <li>Goals scored, goals conceded and the total goals each team usually plays in</li>
          <li>Recent form, head-to-head history, clean sheets and games without scoring, shown on the match page</li>
          <li>The bookmakers’ prices, compared with the model’s probability for every market</li>
        </ul>
        <p className={P}>
          After the day’s matches finish, the model is retrained on the new results, so tomorrow’s predictions already include today’s
          scores. Predictions are re-checked against every result, and each market’s probabilities are adjusted to match how often those
          picks have really come in.
        </p>
      </Block>

      <Block title="How Accurate Are Our Football Predictions?">
        <p className={P}>
          We work to make the predictions as accurate as the data allows, and we measure it. Every settled pick is scored as a win or a loss
          and added to the <Link href="/history" className={A}>track record</Link>, and the 30-day accuracy is shown live in the app. The nightly
          retraining only affects matches that have not started, so it never rewrites the tips of finished games.
        </p>
        <p className={P}>
          Here is the honest part. The confidence figure on each pick is the model’s own probability, so a 75% pick is expected to lose about
          one time in four. No prediction site can promise profit, and betting always carries risk. A sensible habit is to prefer single bets on picks
          with a strong probability, rather than stacking every tip onto one slip.
        </p>
      </Block>

      <Block title="What Makes the Best Football Prediction Site">
        <p className={P}>
          Anyone can call themselves the best football prediction site, so here is what should count: one stated method used for every match,
          a record of results that is kept win or lose, predictions published before kickoff, and no promises of guaranteed wins. {SITE.name} is built
          around those four things, and you can check each of them yourself on the site rather than take our word for it.
        </p>
      </Block>

      <Block title="A Site That Predicts Football Matches Correctly">
        <p className={P}>
          {SITE.name} aims to call matches as correctly as the data allows, for today and tomorrow. Whether it is the result, a goals line or both teams to score,
          each prediction comes from the model’s read of the two teams and is checked against the price on offer. Football is never certain, and
          a good model still loses some of its calls, which is why the confidence rating is shown next to every pick.
        </p>
      </Block>

      <Block title="Free Football Predictions">
        <p className={P}>
          Creating an account is free, and so is reading the daily football predictions, form guides, head-to-head records, league tables and top scorers.
          {' '}<Link href="/plans" className={A}>{SITE.name} Pro</Link> is an optional paid plan for people who want deeper tools such as unlimited AI match questions and
          the full verified pick history. The site does not take bets or hold money, and it is for readers aged 18 and over.
        </p>
      </Block>

      <Block title={`Top Football Prediction Site ${new Date().getUTCFullYear()}`}>
        <p className={P}>
          “Best of” and “top 10” lists are mostly adverts, so instead of claiming a ranking we can’t prove, this is what we think earns a prediction site
          a place on one, and what {SITE.name} offers:
        </p>
        <ul className="list-disc pl-6 flex flex-col gap-gutter-xs font-body text-body-md text-dark-on-surface-variant">
          <li>One stated method, a Poisson model with a Dixon-Coles adjustment, applied to every fixture</li>
          <li>A track record of settled tips, wins and losses together</li>
          <li>A confidence percentage on every pick, so you can see how strongly it is rated</li>
          <li>Broad coverage of leagues and cups, with form, head-to-head and recent results on every match page</li>
          <li>Daily retraining on the latest results, and a comparison with bookmaker prices</li>
        </ul>
      </Block>

      <Block title="Summary">
        <p className={P}>
          {SITE.name} publishes free, statistically modelled football predictions and betting tips every day, each with a clear confidence rating and a public record.
          The aim is simple: give football fans a better-informed picture of a match before kickoff, and be honest that no tip is a certainty.
          Browse today’s predictions above and check the <Link href="/history" className={A}>track record</Link> to see how the model has performed.
        </p>
      </Block>
    </article>
  );
}

export const FAQS: { q: string; a: string }[] = [
  { q: `What is ${SITE.name}?`,
    a: `${SITE.name} is a football (soccer) prediction and statistics site. Every day it publishes predictions and betting tips for matches around the world, each with a suggested betting market, a confidence rating and a comparison with bookmaker prices, next to the form, head-to-head record, league tables and top scorers behind them. Every settled tip is kept in a public track record.` },
  { q: `Are ${SITE.name} football predictions free?`,
    a: `Yes. Creating an account is free and the daily predictions, form guides, head-to-head records, league tables and top scorers are free to read. ${SITE.name} Pro is an optional paid plan with extra tools such as unlimited AI match questions and the full verified pick history.` },
  { q: 'Where do the football predictions come from?',
    a: `Every tip comes from our own statistical model. It measures how many goals each team scores and concedes in its league, weights recent matches more heavily, and builds a grid of likely scorelines with a Poisson model and a Dixon-Coles adjustment. Every market (result, goals lines, both teams to score, double chance) is read from that one grid.` },
  { q: 'How accurate are the predictions?',
    a: `Accuracy varies by market and by match, so we show the evidence instead of a slogan: every settled pick is recorded as a win or a loss in the track record, and the 30-day accuracy is shown live in the app. The confidence figure on each pick is the model’s own probability, so a 75% pick is still expected to lose about one time in four.` },
  { q: 'How can I win bets using these predictions?',
    a: `Nobody can guarantee a winning bet. What helps is to favour picks with a strong probability, prefer single bets to large accumulators, stake only what you can afford to lose, and read the form and head-to-head data on the match page before you decide. Treat each tip as one input, not a certainty.` },
  { q: 'When are the predictions published and updated?',
    a: `Predictions for the next days are generated ahead of time and refreshed through the day as results and line-ups arrive. After the day’s matches finish, the model is retrained on the new results and the matches that have not started are predicted again.` },
  { q: 'How do you predict football matches?',
    a: `A good football prediction starts with data. The model measures how many goals each team scores and concedes in its own league, with recent results counting more, and adds a home-advantage figure. It turns that into expected goals for both sides, then into the probability of every scoreline with a Poisson model and a Dixon-Coles adjustment. Every market is read from those scorelines, and the probabilities are adjusted to match how often similar picks have really come in.` },
  { q: 'What does over 2.5 goals mean in football betting?',
    a: `Over 2.5 goals wins when a match has three or more goals in total, for example 2-1 or 3-0. Under 2.5 goals wins when there are two goals or fewer, for example 1-1 or 1-0. The 0.5 in the name means there is no push: every bet wins or loses.` },
  { q: 'What is BTTS (both teams to score)?',
    a: `Both teams to score, also written BTTS or GG, wins when each side scores at least once, whatever the result: 1-1, 2-1 and 3-2 all win, while 1-0 and 0-0 lose. Each match page shows the model’s probability for it.` },
  { q: 'What is double chance in football betting?',
    a: `Double chance covers two of the three results in one bet: home or draw (1X), away or draw (X2), or home or away (12). Because two outcomes win, it is safer than a single result bet, and the price is shorter.` },
  { q: 'Which is the most accurate football prediction site?',
    a: `No site can honestly claim it without independent proof, so judge any prediction site yourself: does it state its method, publish every result win or lose, show a probability for each pick, and avoid promises of guaranteed wins? ${SITE.name} is built around those checks, and its track record is there for you to read.` },
  { q: 'Where can I find football tips for today?',
    a: `The home page lists football predictions and betting tips for today and tomorrow, grouped by league, with the most confident picks first. Each weekday and each market (1X2, over 2.5 goals, both teams to score, double chance and more) also has its own page. No tip is guaranteed, so check the form and head-to-head data on the match page before you decide.` },
  { q: 'Where can I find football accumulator tips?',
    a: `Every weekend ${SITE.name} publishes a treble or a double for Saturday and Sunday on the football accumulator tips page, with the odds of each leg and the model’s chance that all of them win. Cards appear about three days before kick-off, once bookmakers have published prices. An accumulator loses if any leg loses, so keep it short and stake only what you can afford to lose.` },
  { q: 'Are these AI football predictions?',
    a: `The picks come from a statistical model (Poisson goals with a Dixon-Coles adjustment), not a chatbot, and every tip is rated the same way. ${SITE.name} also has an AI assistant that explains a match, answers questions about it and, for Pro members, builds accumulators from the model’s picks. Neither can promise a win.` },
  { q: 'Which leagues and betting markets do you cover?',
    a: `Leagues and cups from around the world, including the Premier League, La Liga, Serie A, Bundesliga, Ligue 1, the Champions League and Europa League. The markets are 1X2, double chance, over 1.5, 2.5 and 3.5 goals, under 2.5 and 3.5 goals, and both teams to score.` },
  { q: `Is ${SITE.name} legit and safe?`,
    a: `${SITE.name} is a predictions and statistics site. It does not take bets, hold funds or ask for payment to read the free predictions. You must be 18 or over, and betting should only be done with money you can afford to lose. If gambling stops being fun, stop and seek help.` },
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
