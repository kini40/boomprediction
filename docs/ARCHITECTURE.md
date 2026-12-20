# Premier Predictz architecture map

Derived from the exported Stitch design (`probet_design_system.md` + 12 screens). The export did not include
`tailwind.config.js`, `components/` or `images/`; the Tailwind theme is inlined in every screen and matches the
design-system doc, so it was lifted verbatim into `apps/web/tailwind.config.js`.

## Screen -> route map (web)

| Design screen | Web route | Layout |
|---|---|---|
| welcome | none: `/welcome` redirects to `/` | dropped, so predictions open without an account |
| log_in_register (Log In / Register / OTP) | `/auth` | single column |
| home, home_desktop | `/` | mobile: stacked + floating dock; `lg+`: left rail, 8/4 grid, blog under AI Companion |
| match_center | `/matches/[id]` | Overview / Analytics / Lineups / Stats / Form / H2H / Recent / AI(PRO) tabs |
| ai_assistant | `/ai` | chat, match analyst, team comparison, saved reports (Pro) |
| history | `/history` | accuracy summary + settled picks |
| plans | `/plans` | monthly/yearly, by card or bank transfer |
| settings | `/settings` | profile, notifications, subscription, delete data, logout |
| blog_article_reader, blog_article_reader_desktop | `/blog/[slug]` | mobile column / `lg+` 8/4 grid with related picks |
| admin_panel_blog_editor | `/admin` | admin-only: Blog & CMS, Matches & Tips, Users & Pro, AI Model Logs |

Pages added after the design export, in the same theme:

| Web route | What it is |
|---|---|
| `/scanner` | filter upcoming fixtures; saved searches and alerts |
| `/slip` | prediction slip, saved slips and results, accumulator assistant |
| `/analytics` | how published tips have done |
| `/saved` | followed teams and competitions, saved and recently viewed matches |
| `/notifications` | in-app notifications and their settings |
| `/more` | the menu on phones |
| `/shared/[token]`, `/shared/slip/[token]` | a report or slip shared by link |

## Who can see what

Every prediction page is public: home, match pages, the scanner, the slip builder, analytics, history, plans and
articles. An account is only needed for premium (buying a plan, and the AI features), to keep things
(slips, saved matches, follows, notifications, bookmarks, settings) and for the admin panel.
`AppShell` is public unless a page passes `requireAuth` or `admin`; the server enforces the same rules on the API.

What a Pro plan adds is listed in `src/server/lib/entitlements.ts`, which also feeds the Plans page. A route asks
`canUse(user, feature)` and leaves Pro data out of the response otherwise, so hiding it is not left to the browser.

## How it runs

One Cloudflare Worker (`apps/web/worker.ts`) serves the Next.js site and the API, and handles the cron trigger.
API routes are in `src/server/routes` behind one Next.js catch-all (`src/app/api/v1/[...path]`); public pages call the
same code directly. Long jobs run as the `premierpredictz-sync` Workflow, one step per phase. A lock in `job_state` keeps two
jobs from overlapping. D1 allows 1,000 queries per run, so the sync writes in bulk (`json_each`) rather than row by row.

Before the football job, each cron run settles slips and creates notifications (`services/notifications.ts`). These need
only the database, so they run when the football provider is unavailable. Saved-search alerts are checked in batches of 25
per run, each search about once an hour.

The AI never supplies a figure. Probabilities come from the model and the database; Claude only words them, and a reply
containing a number that was not given to it, or a promise, is discarded for the built-in wording (`services/llm.ts`).
Requests are limited per day (`AI_DAILY_LIMIT_PRO`, `AI_DAILY_LIMIT_TOTAL`).

## Database (D1) - `apps/web/migrations/`

users, refresh_tokens, otp_codes, subscriptions, leagues, teams, matches, match_predictions (one row per
available market, exactly one `is_selected`), match_events, match_lineups, match_stats, standings, scorers,
posts, post_matches, post_reads, bookmarks, ai_conversations, ai_messages, match_injuries, odds_history (a row each time
a price changes). Each tipped match keeps the expected goals and ratings it was predicted from (`home_xg`, `away_xg`,
`model_inputs`). For members: ai_usage, ai_reports, saved_searches, slips, slip_selections, favourites,
user_preferences, saved_matches, recently_viewed, notifications.

It also holds `training_results`, `model_calibration`, `model_params` (model training), `job_state`, and `match_odds`
(per match and market: the best bookmaker price and who offers it, the bookmakers' consensus
probability with their margin removed, and how many bookmakers priced it). Match payloads carry it as `odds` on every
market and on the tip: `{ price, bookmaker, implied, books, edge, value, updatedAt }`, where `edge` is model confidence
minus the bookmakers' probability (points) and `value` the expected profit per 100 staked at the best price (%).

`model_runs` logs each daily retraining (new results, backtest Brier score, published accuracy).

`past_results` and `insights_sync` cache the finished games behind `GET /matches/:id/insights`
(form, head-to-head, recent matches and a written preview, all before kickoff; downloaded on first view, refreshed after 6 hours).

"Active Pro" = a subscription row with status `active` and `current_period_end` null or in the
future. It is evaluated from the DB on every gated request, so admin grant/revoke takes effect immediately.

## API (`/api/v1`, JWT bearer)

- Auth: `POST /auth/register|login|refresh|logout`, `POST /auth/otp/request|verify`
- Me: `GET|PATCH|DELETE /me`
- Subscription: `GET /plans`, `GET /subscription`, `POST /subscription/checkout`, `GET /subscription/verify`, `POST /subscription/cancel`, `POST /billing/paystack/webhook`
- Matches: `GET /matches`, `GET /matches/:id`, `GET /matches/:id/analysis|insights`; Stats: `GET /stats/accuracy|performance`
- Leagues: `GET /leagues`, `GET /leagues/:slug/standings|scorers`, `GET /teams?q=`
- Scanner: `GET /scanner`, `GET /scanner/leagues`, `POST /scanner/ask` (Pro), `/scanner/searches` (Pro)
- Slips: `POST /slips/quote`, `GET|POST /slips`, `PUT|DELETE /slips/:id`, `POST|DELETE /slips/:id/share`
- Personal: `/me/favourites`, `/me/preferences`, `/me/dashboard`, `/me/saved`, `/me/viewed`, `/notifications`
- Shared, no account: `GET /shared/reports/:token`, `GET /shared/slips/:token`
- Blog: `GET /posts`, `GET /posts/:slug`, `POST /posts/:slug/read`, `PUT|DELETE /posts/:slug/bookmark`
- AI (**Pro only**): `POST /ai/chat|reports|accumulator|risk`, `GET /ai/conversations`, `GET /ai/usage`
- Admin (**admin role**): `GET /admin/kpis`, posts CRUD, `POST /admin/media`, `GET /admin/matches`,
  `PATCH /admin/matches/:id`, `PUT /admin/matches/:id/tip`, `GET /admin/users`,
  `POST|DELETE /admin/users/:id/pro`, `GET /admin/model-stats`
