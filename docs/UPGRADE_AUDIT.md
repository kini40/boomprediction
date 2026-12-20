# Premier Predictz upgrade: audit and plan

Audit of the code on `main` (commit `93cac2f`) and the live database, 12 December 2026.

## What the app is today

One Cloudflare Worker serves the Next.js site, the API (`apps/web/src/server`) and the background jobs (cron every
2 minutes, Workflow `premierpredictz-sync`). Data is in D1, images in R2. Football data comes from API-Football.

The prediction engine is a Dixon-Coles / Poisson goals model: team attack and defence ratings fitted on about 139,000
results, turned into 13 markets and then calibrated per market on held-out matches. It is retrained nightly.

Live data at the time of the audit: 957 matches (239 upcoming with a pick), bookmaker odds for 395, line-ups for 293,
5 non-football matches (all made-up sample data), 1 user.

## Feature by feature

| Requested | Already there | Reuse | Missing |
|---|---|---|---|
| **1. Match centre** | Page with overview, lineups, stats, form, H2H, recent, AI tabs; odds against the model; written preview | All of it | Expected goals (computed but thrown away), correct scores, probability charts, league positions, injuries, per-market results, explanation of the numbers |
| **2. Fixture scanner** | `listMatches` filters by league, date, status, confidence | Query layer, match cards | Filters on any market, xG, form; saved searches; export; the page |
| **3. Slip builder** | Nothing (`match_odds` and settlement rules exist) | `evaluateMarket`, odds | Tables, maths, correlation handling, sharing, settlement, page |
| **4. Personalisation** | Account, name, one notifications switch, article bookmarks | `users`, `/me`, settings page | Favourites, preferences, saved items, recently viewed, notifications |
| **7. AI** | Pro assistant with 11 research tools (team, form, squad, injuries, head-to-head, league, prediction, best picks, record); conversations saved | Tool loop, rule-based fallback | Scanner, slip and comparison tools; reports; historical comparison; **usage records and limits** |
| **8. Pro** | Plans, 3-day trial, admin grants, server guard `requirePro` | `subscriptions` | Per-feature entitlements, upgrade prompts, usage limits, **any way to take payment** |

## Database changes

Nothing existing is replaced; each phase adds a numbered migration.

| Phase | Change | Why |
|---|---|---|
| 1 | `matches.home_xg`, `away_xg`, `model_inputs`, `injuries_synced_at` | Keep what the model worked from, so pages and the AI quote it instead of recomputing |
| 1 | `match_injuries` | Team news from the provider |
| 1 | `odds_history` | Odds movement later. History cannot be back-filled, so collection starts now |
| 2 | `ai_usage`, `match_reports` | Metering and saved, shareable reports |
| 3 | `saved_searches` | |
| 4 | `slips`, `slip_selections` | |
| 5 | `user_preferences`, `favourites`, `saved_items`, `recently_viewed`, `notifications` | `bookmarks` stays for articles |
| 6 | none expected | `subscriptions` already holds what entitlements need |

## Outside services

- **API-Football** (already connected): `/injuries` per fixture is new to the match page. Everything depends on the daily
  request budget and on which competitions the provider covers.
- **Anthropic** (already connected): more features mean more spend.
- **Payment provider**: not connected. Needed before anyone can pay.
- **Email or push**: not set up. Notifications can be in-app only until then.

## Risks

1. **AI cost is not capped per person.** The site is public, registration is open and the trial unlocks the assistant,
   limited only to 20 requests a minute per address. This should be fixed first in Phase 2.
2. **No payments.** "Failed payments" cannot be built or tested without a provider. Choosing one depends on your country.
3. **Correct scores and market percentages come from different steps.** Market percentages are calibrated; a score grid
   can only come from the goals model before calibration. The page must say so. Home/draw/away are also calibrated one by
   one, so they add up to between 92% and 107%.
4. **Little player data.** Only league top scorers are stored. Injuries, line-ups and player figures appear only where the
   provider has them.
5. **Football only.** The other sports are sample matches, so the scanner and slips should not offer them.
6. **Cloudflare limits.** A Worker has 128 MB of memory and D1 allows 1,000 queries per run. Pages must never load the
   ratings; the scanner and notifications must work in bulk.
7. **"Ad-free" has nothing to remove** because the site shows no ads.
8. **Advertising rules.** Slips with stakes and returns look like betting to ad reviewers. Keep them clearly analysis
   only.
9. **Free stays free.** The pick history page, markets, odds, form and head-to-head are public today. "Full prediction
   history" and "advanced analytics" as Pro features therefore mean new extras, not locking these.

## Phase 1: done and deployed (commit 88c58b0)

**Built**

- Match page: **Analytics** tab (result bar, expected goals, three likeliest scores, why the model says so, league
  positions, leading players), the result bar and expected goals on Overview, team news on Lineups, and on finished
  matches a mark against each market saying whether it happened.
- Pro: every scoreline up to 5-5, each team's goal chances and the expected goals calculation. Served by
  `GET /api/v1/matches/:id/analysis`, which leaves them out without an active plan.
- Pro feature list on the Plans page now comes from `entitlements.ts` and lists only what works. Live win probability,
  multi-sport coverage and instant alerts were removed because nothing did them.
- Data: migration `0002_match_centre.sql`, expected goals and ratings saved with each prediction, odds history recorded,
  injuries downloaded on demand.

**Checked**

Type-check, the test suite and the production build pass. In a local run: visitor and Pro views, a finished match, and a
375px wide screen.

**Outstanding**

- **Team news has not been seen with real data.** The provider's daily request limit was used up during testing, so it is
  covered by tests with a made-up response only. Check it on a match within three days once the limit resets.
- Predictions made before this change have no saved expected goals. The nightly retrain predicts upcoming matches again
  and fills them in; finished matches stay without.
- Odds movement is recorded but not shown yet.
- Player statistics are limited to the competition's scoring chart, and odds comparison to the best price against the
  bookmaker consensus (individual bookmakers are not stored).
- The retrain also replaces tips edited by hand in the admin panel on upcoming matches. This was already so before.
- AI use was not metered at this point (risk 1); Phase 2 fixed that.

## Phase 2: done and deployed (commit cb64fde)

**Built**

- AI limits: every chat message and report is taken from a daily allowance in one statement (`ai_usage`): 10 a day on a
  trial, 50 on a paid plan, 500 for the whole site (`AI_DAILY_LIMIT_*`). Tokens used are recorded.
- **Match analyst** and **team comparison** (`/ai`, new tabs): the figures come from the database; Claude writes only the
  assessment, and it is thrown away if it contains a number that is not in the data or promises an outcome. Without an AI
  key a plain summary is used. Each report lists what it could not check.
- Historical comparison inside the match report: how tips of the same type and confidence, and matches with similar
  expected goals, turned out, with the sample size.
- **My reports**: saved, deletable, and shareable by a public link (`/shared/<token>`).

**Outstanding**

- Not tried against the real Claude API; tests use a stand-in.

## Order of work

| Phase | Contents | Size | Depends on |
|---|---|---|---|
| 1 | Match centre, entitlements, data groundwork | Medium | |
| 2 | AI usage metering first, then analyst, comparison, historical matches, reports | Large | 1 |
| 3 | Fixture scanner, filters, saved searches, natural-language search | Medium | 1 |
| 4 | Slip builder, risk analyser, daily accumulator | Large | 1, 3 |
| 5 | Preferences, saved items, notifications | Large | 3, 4 |
| 6 | Usage limits, upgrade experience, payments | Medium | provider choice |
| 7 | Testing and release happen after every phase, not only at the end | | |

Two changes from the suggested order: the entitlement check is built in Phase 1, so that new Pro analysis is never free
first and locked later; and AI metering moves to the start of Phase 2 because of risk 1.

## Phase 3: done and deployed (commit cb64fde)

**Built**

- **Fixture scanner** (`/scanner`): upcoming football fixtures filtered by day, competition, market and probability
  (free), and by expected goals, form, home and away records, scoring rates, odds range and data quality (Pro, checked
  by the server). Sorting, CSV export, and a link from each result to its match.
- Saved searches (Pro, up to 20) and a plain-English box (Pro): Claude only picks filter values, which are validated;
  results always come from the database. A word-matching reader is used when AI is unavailable.

**Outstanding**

- Football only: the other sports are sample data, so there is no sport filter.
- Form filters only cover teams whose history has been downloaded; the page says how many fixtures were left out.

## Phase 4: done and deployed (commit cb64fde)

**Built**

- **Prediction slip** (`/slip`): add from match pages and the scanner, swap or remove selections, combined probability and
  odds, returns on a hypothetical stake. Selections from one match take their joint chance from the score model, are
  flagged, and get no combined odds. Works without an account; signing in adds saving, editing until kickoff, sharing by
  link (stake and owner hidden), and automatic results.
- **Daily accumulator** (Pro): the highest probabilities with enough data, one per match, with an explanation, sent to the
  slip on request.
- **Risk analysis** (Pro): reasons per selection (probability, data, bookmaker gap, price movement, injuries) and for the
  slip as a whole. The lowest level is "moderate"; nothing is ever called safe.

**Outstanding**

- A postponed match leaves its selection open; only a match that has been removed voids it.

## Phase 5: done and deployed (commit cb64fde)

**Built**

- Follow teams, competitions, markets and sports; save matches; recently viewed; a dashboard at `/saved`.
- **Notifications** (`/notifications`, unread count in the menu): new tips for what you follow, fixture within a day,
  line-ups, kickoff, full time and whether the tip came in, settled slips, and new fixtures for saved searches (Pro,
  checked hourly). Each kind can be switched off.
- The cron now settles slips and sends notifications before, and independently of, the football data job.
- Preferences: hide bookmaker odds; the home page opens on a favourite sport.

**Outstanding**

- In-app only. There is no email or push provider.
- "Line-ups" and "kickoff" depend on the football data arriving in time.

## Phase 6: done and deployed (commit cb64fde)

**Built**

- Pro, checked on the server: AI analyst and reports, accumulator, risk analysis, scanner advanced filters, saved
  searches and alerts, question-to-filters, full correct-score grid, expected-goals breakdown, odds movement,
  performance analytics. Without a plan each shows what it does and how to get it.
- **Analytics** (`/analytics`): hit rate and average stated confidence for everyone; by week, confidence band, market
  and competition for Pro. Tips made after kickoff are never counted.
- **Odds movement** chart on the match Analytics tab, once a price has changed at least once.
- Plans page states the daily AI request limits (`AI_DAILY_LIMIT_TRIAL`, `AI_DAILY_LIMIT_PRO`).
- Navigation: the sidebar lists every section; on phones the bar holds Home, Scanner, Slip, Saved and a More menu.

**Not built**

- Payments. There is no processor yet, so paid renewal, failed payments and proration cannot exist or be tested. A trial
  starts without a card and ends on its own.
- "Ad-free": the app shows no ads, so there is nothing to remove.
- Free features stayed free.

## Phase 7: done and deployed (commit cb64fde)

- Type check, all tests and the production build pass. Migrations 0003 to 0006 are applied to the live database.
- Clicked through in a local browser, signed out and with a trial account, at desktop width and in 375px frames.
- Found and fixed on the way: the AI Analyst crashed when opened from a match page's report link; the risk summary
  repeated its first line; team comparison chose between a team's league tables arbitrarily; alerts could have used up
  the database query allowance of one cron run.

**Still to check**

- AI writing against the real Claude API (tests and local checks use a stand-in or the built-in wording).
- Injuries and line-ups with fresh data from the football provider.
