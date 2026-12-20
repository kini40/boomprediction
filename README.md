# Premier Predictz

AI sports prediction web app built from the Stitch design export (`design/`), as a monorepo:

| Path | What |
|---|---|
| `apps/web` | The whole app: Next.js 16 + Tailwind 3.4 website, REST API under `/api/v1/*` and background jobs, on Cloudflare (Workers, D1, R2, Workflows) |
| `apps/web/src/server` | The API and the data, prediction and sync code |
| `docs/ARCHITECTURE.md` | Screen → route map, database, API list |
| `docs/DEPLOY.md` | Putting it online |

## Run it locally

Requires Node ≥ 20. Nothing else to install: the database and image storage are local copies of Cloudflare's, kept in
`apps/web/.wrangler`.

```bash
npm install
cp apps/web/.dev.vars.example apps/web/.dev.vars   # settings and keys; the defaults work
cp apps/web/.env.example apps/web/.env.local       # public values shown on the site

npm run db:migrate    # creates the local database
npm run seed          # sample data (refuses to run on a production or remote database)
npm run dev           # site and API on http://localhost:3000
```

Demo accounts created by the seed (development only):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@premierpredictz.test` | `AdminPass123!` |
| Pro user | `wade@premierpredictz.test` | `ProUser123!` |
| Free user | `elena@premierpredictz.test` | `FreeUser123!` |

To make your own admin instead: set `ADMIN_EMAIL` and `ADMIN_PASSWORD`, then `npm run admin:create -w @premierpredictz/web`.
Scripts work on the local database unless you add `-- --remote`.

## Live football data (API-Football)

Put `API_FOOTBALL_KEY` in `apps/web/.dev.vars` (git-ignored; see `.dev.vars.example`). With a key the API mirrors **every football match the
provider lists** - top leagues, lower divisions, domestic cups, national-team and international tournaments - for the last 2 and next
2 days (7 days ahead for the curated Premier League / LaLiga / Serie A / Bundesliga / Ligue 1 / Champions League). Teams, competitions
and top scorers come with **logos, country flags and player photos** (served from the provider's image CDN; the generated crest is the
fallback if an image fails). Tables and top scorers are kept for the six curated competitions; events, line-ups and stats are fetched
on demand when a match is opened (and in bulk for the curated competitions).

**How picks are made.** The sync downloads each competition's finished results (current + previous season) into `training_results`
and fits attack/defence ratings for every team (time-decayed Poisson model with a home edge; teams with few games stay near average).
Ratings turn into expected goals, and a Poisson goals model with the Dixon-Coles low-score correction (rho fitted on the backtest, about -0.035) turns those into a probability for 13 markets. Those probabilities are then **calibrated per market** against a held-out backtest
(ratings fitted on the first 70% of each competition, scored on the last 30%; isotonic curves are stored in `model_calibration`), so a
displayed 70% means roughly 70% of similar predictions came true. The backtest runs on first sync and weekly after.

Every match with a prediction gets exactly **one tip**: among markets at or above `MIN_TIP_CONFIDENCE` (55) the one that beats its own
base rate by the most wins, so the mix follows the data instead of defaulting to "over 1.5". The draw is never the tip. **Matches the
model cannot predict are hidden** from the app and API. The home page shows up to three "top picks" (calibrated confidence >=
`TOP_PICK_MIN_CONFIDENCE`, ranked by edge) and then one collapsible dropdown per league; a league's matches load when it is opened.

Matches that had already started when first seen are predicted from ratings built only on results from before that day and are labelled
**Backtest**: they appear in the feed but are never counted in the published accuracy. Live predictions are made before kickoff. The
accuracy card shows a dash until 10 live picks are verified. Treat the output as analysis, not advice.

**Keeping results current.** The 2-minute tick follows live games, and also looks up any match that kicked off over 3 hours ago but is
still not marked finished (in batches, at most every 30 minutes), so tips settle even after missed runs.
`npm run sync -w @premierpredictz/web -- --catch-up` does the lookup on demand.

**Daily retraining.** Once a day, after `RETRAIN_HOUR_UTC` (default 03:00 UTC, when the day's late games are done), the model learns from every finished match: it downloads the new results (yesterday's and today's games),
refits the backtest, the Dixon-Coles parameter and every market's calibration curve on all results, then predicts every match that has not
started again with the new ratings. Tips of finished matches are never touched, so the published record stays honest. Each run is logged to
`model_runs` and listed at `GET /api/v1/stats/model-runs` (new results, held-out matches, Brier score, the published 30-day accuracy at the
time); `npm run sync -w @premierpredictz/web -- --retrain` runs it on demand. A team is rated within the competition of its latest 20 games *as of the
prediction date*, so promoted and relegated teams are compared with their new division (before, a relegated side was still rated in its old
league). Rating settings (200-day half-life, prior of 8 games) were chosen with `npx tsx scripts/tune-ratings.ts`, which scores each setting on
the last 45 days of finished matches.

**Keeping the database small.** The nightly run ends by deleting data past its retention window (`apps/web/src/server/services/maintenance.ts`,
all the limits are in one table there): market rows other than the published tip after 30 days; bookmaker prices, events, line-ups and
statistics after 90 days; finished matches with their published tips after 2 years (a match a news post links to is kept); training results
after 800 days (at a 200-day half-life they count for about 6%) and any dated in the future; cached form / head-to-head downloads that
nothing refreshed for 60 days, with the past results only they pointed at; and sign-in tokens and codes a week after they expire. The
size stays roughly steady instead of growing for ever; every night's run records how much it removed and the database size
(`prunedRows`, `databaseMB` at `GET /api/v1/stats/model-runs`), so growth is visible. See what would go with
`npm run sync -w @premierpredictz/web -- --prune --dry-run`; `--prune` without `--dry-run` does it.

**Match page.** Besides tips, line-ups and stats, a football match has **Form** (last 10 games: results, goals, over 1.5/2.5/3.5, both teams
scored, clean sheets, rest days, home and away split), **H2H** (last 10 meetings: wins, draws, goals per match, both-teams-scored and over 2.5
rates, the scores), **Recent** (each team's last 10 games with Total/Home/Away and full-time/half-time views) and a written **Preview**
built only from those numbers plus the tip and its odds. Everything is shown as it stood before kickoff.

The 6-hourly refresh **prefetches** this for every shown match (the next 8 days and the last 2), soonest kickoff first, into `past_results`, so no
page waits on the provider. A team's last games are downloaded again only after it has played, or after 3 days; a pairing's meetings after 14 days.
The first run is large (about 3 requests per match) so it works in chunks of at most 1,800 requests and keeps 1,500 spare for the daily
budget; later refreshes continue until everything is stored (`npm run sync -w @premierpredictz/web -- --insights` runs a chunk now). A match opened
before its turn is downloaded on the spot. **Line-ups** are polled every 8 minutes, from 100 minutes before kickoff until they appear (about an
hour out), for the major competitions; **live stats and events** refresh on every 2-minute tick for those competitions, and for any other match
while it is open.

**Bookmaker odds.** With the same API-Football key, each sync also pulls pre-match odds (match winner, double chance, over/under, both teams
to score) for the predicted matches and stores them in `match_odds`: the best price on offer and who offers it, plus the bookmakers'
consensus probability with their margin removed. They appear next to every tip and market (`odds` in the API: `price`, `bookmaker`, `implied`,
`books`, `edge` = model minus bookmakers in points, `value` = expected profit per 100 at the best price). A refresh costs roughly 100-400
provider requests; set `ODDS_SYNC_ENABLED=false` to turn it off, or run `npm run sync -w @premierpredictz/web -- --odds` for a one-off refresh.
**The odds are information, not a recommendation.** `npm run odds:compare -w @premierpredictz/web` scores the model against the bookmakers on finished
matches (the provider keeps odds for about 7 days). On 1,556 matches from 5-10 Dec 2026 the bookmakers were more accurate than the model in
every market (Brier 0.2113 vs 0.2195 over all markets), and the model's disagreements did not pay: where the model was 10+ points above the
market, the outcome happened 38.8% of the time (market said 40.5%, model said 57.9%) and flat-staking lost 8.6%. Flat-staking every
published tip at the best price returned -4.0% (average price 1.33). So a large gap between the model and the market is more often a model
error than an edge.

On Cloudflare a cron trigger fires every 2 minutes: it polls live scores **only while a tracked game is in play**, and starts
the full refresh (every 6 h) and the nightly retrain as Workflows (`SYNC_ENABLED=false` turns it all off). `npm run dev` does
not run the cron, so locally you run jobs by hand:

```bash
npm run sync -w @premierpredictz/web                    # full refresh now
npm run sync -w @premierpredictz/web -- --purge-sample  # first time: also delete the seeded sample football matches
npm run sync -w @premierpredictz/web -- --train         # download results history and re-run the backtest/calibration only
npm run sync -w @premierpredictz/web -- --reanalyse     # re-predict every upcoming match with the current model
```

Admins can also start a full refresh on the deployed site with `POST /api/v1/admin/sync`. Basketball, tennis, baseball,
cricket and MMA are still seeded sample data (API-Football is football-only). `ANTHROPIC_API_KEY` in `.dev.vars` switches the
AI assistant to Claude. Tests use neither key, so they never spend credits.

## Deploying

One command deploys the site, API and background jobs to Cloudflare. The first time there are a database, buckets, secrets
and your existing data to set up: follow [docs/DEPLOY.md](docs/DEPLOY.md).

## Checks

```bash
npm test            # API and background-job tests, each file on a fresh local D1 database
npm run typecheck
npm run build
```

## Behaviour worth knowing

- **Pro gating is enforced by the API** (`403 PRO_REQUIRED` on `/ai/*`), evaluated from the database on every request, so grant/revoke applies immediately. The web UI only hides controls as a convenience.
- **Roles are read from the database**, not the token: demoting an admin takes effect on their next request.
- **No payment processor is connected.** "Start 3-Day Free Trial" grants Pro for 3 days without collecting anything; after it expires access ends. Admins can grant Pro manually (Admin → Users & Pro). Wire Stripe (or similar) to `subscriptions` before charging anyone.
- **AI assistant**: with `ANTHROPIC_API_KEY` set it uses Claude (`AI_MODEL`, default `claude-sonnet-5-5`) with research tools (`apps/web/src/server/services/aiTools.ts`): team overview, form, season stats, squad, injuries, transfers, fixtures, head-to-head, league tables and scorers, the model's prediction for a match (every market, bookmaker prices), best picks by market or league, and the published track record. Each tool reads Premier Predictz' own data first; squad, injuries, transfers, stats and team profile come live from API-Football, cached for 1 to 24 hours and skipped when fewer than 400 daily requests remain, so chatting can never starve the sync. Tools are read-only and store nothing (the only growth is the chat history the app already kept). An answer uses at most 6 tool rounds and about 40 seconds, and the system prompt forbids stating anything the tools did not return. Set `AI_WEB_SEARCH=true` to also let it search the web (billed per search by Anthropic; must be enabled for your account). Without a key the assistant answers from stored picks with rules. Try it with `npx tsx scripts/ai-try.ts "Tell me about Arsenal"` in `apps/web`.
- **Predictions** come from a Poisson model over team expected goals (football) and a rating model (other sports). Seed data is sample data, not a live feed — plug a real fixtures/results provider into the `matches` tables before launch. Tips settle Won/Lost automatically when an admin ends a match with a score; the 30-day accuracy shown is computed from those settled picks.
- **Only well-covered competitions get predictions.** The list lives in `apps/web/src/server/lib/publishedLeagues.ts`: top flights, the big second tiers, major cups and international tournaments. Lower divisions, regional groups, youth, reserve and women's leagues and small-country competitions are not stored, trained or predicted, because their history is too thin to rate teams reliably. A domestic league also needs `MIN_LEAGUE_HISTORY` finished matches on file. To add a competition, add its provider id to the list; `npm run leagues:check -w @premierpredictz/web` compares the list with the provider (one request). The nightly clean-up deletes leftover unsettled matches of dropped competitions; settled tips stay in the track record until the two-year retention removes them.
- **OTP sign-in / "Forgot password"** emails a 4-digit code. It is sent through Cloudflare Email Service. In development the code is only logged (and returned in the response when `DEV_EXPOSE_OTP=true`).
- Google / Apple sign-in buttons from the design are shown disabled ("coming soon").
- Blog HTML is sanitized on the server with an allowlist; uploads accept PNG/JPEG/WEBP/GIF only (checked by file signature, max 5 MB, no SVG).
- The Settings page's Help / Privacy / Terms text is short placeholder copy — replace it with your real policies.
