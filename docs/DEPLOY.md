# Deploying Premier Predictz

Everything runs on Cloudflare as one Worker:

| Piece | Cloudflare product |
|---|---|
| Website and API | Workers (Paid plan, about $5/month) |
| Database | D1 |
| Uploaded images, cached pages | R2 |
| Live scores, 6-hourly sync, nightly retrain | Cron Trigger + Workflows |
| Sign-in codes | Email Service (public beta) |
| Domain, DNS, HTTPS | Cloudflare |

Run the commands below from the repository folder, in this order. They use PowerShell syntax where it differs.

> **Status.** Not deployed yet. Before the first deploy: create the D1 database and put its id in `wrangler.jsonc`, add the
> custom domain to `routes` there and set `SITE_URL` / `MAIL_FROM`, set the secrets, then create your own admin account.

## 1. Before you start

- **Windows only:** turn on *Settings → System → For developers → Developer Mode*. Without it the Cloudflare build stops
  with `EPERM: operation not permitted, symlink`.
- `npm install`, then `npx wrangler login`.
- A domain on Cloudflare (buy it under *Domain Registration*, or move an existing domain's nameservers).

## 2. Create the database and buckets (once)

```powershell
cd apps/web
npx wrangler d1 create premierpredictz        # copy the database_id it prints into wrangler.jsonc
npx wrangler r2 bucket create premierpredictz-next-cache
npx wrangler r2 bucket create premierpredictz-media
npm run db:migrate:remote                 # creates the tables
```

## 3. Move your existing data (before the first deploy)

Otherwise the site starts empty and downloads months of history again, which uses up your football-data quota.

If your local database already holds your data:
```powershell
npm run db:export
npx wrangler d1 execute premierpredictz --remote --file .wrangler/data.sql
del .wrangler\data.sql                    # it contains email addresses and password hashes
```
Uploaded images are not part of that. Copy each one with
`npx wrangler r2 object put premierpredictz-media/uploads/<file name> --file <path> --content-type image/png --remote`.

If your data is still in the old PostgreSQL database and it is running, this copies data and images in one go
(it **empties** the Cloudflare tables first, so never run it once people have signed up):
```powershell
npm run db:from-postgres -- --remote
```

Then remove the sample accounts (their passwords are printed in the README) and make your own admin:
```powershell
npx wrangler d1 execute premierpredictz --remote --command "DELETE FROM users WHERE email LIKE '%@premierpredictz.test'"
$env:ADMIN_EMAIL = 'you@example.com'; $env:ADMIN_PASSWORD = 'a long unique passphrase'
npm run admin:create -- --remote
```

## 4. Settings and secrets

In `wrangler.jsonc`, set `vars.MAIL_FROM` to the address sign-in codes come from, for example `no-reply@yourdomain`.

Create `apps/web/.env.production` (copy `.env.example`). Its `NEXT_PUBLIC_*` values are built into the pages:
your site address, contact links and operator details.

Build and deploy, then add the secrets:
```powershell
npm run cf:deploy
npm run secrets:push        # sends the keys in .dev.vars, and creates the sign-in secret the first time
```
Until then, signing in and the background jobs fail. To set or remove one secret by hand:
`npx wrangler secret put NAME`, `npx wrangler secret delete NAME`. `ANTHROPIC_API_KEY` is optional. Note that Pro members
can use the AI assistant, which spends your Anthropic credits.

Optional settings go in `vars` too: `SYNC_ENABLED`, `ODDS_SYNC_ENABLED`, `RETRAIN_HOUR_UTC`, `MIN_TIP_CONFIDENCE`,
`TOP_PICK_MIN_CONFIDENCE`, `AI_MODEL`, `AI_WEB_SEARCH`.

## 5. Domain and email

- The domain and `www` are custom domains in `wrangler.jsonc` (`routes`), so a deploy attaches them. The zone must be in the same Cloudflare account.
- Set `NEXT_PUBLIC_SITE_URL` in `.env.production.local` to the domain before building: canonical links, the sitemap and structured data use it.
- Email: `npx wrangler email sending enable yourdomain` onboards the domain used in `MAIL_FROM` (Cloudflare adds its DNS records). Until then, "email me a code" and "forgot password" do not deliver.
- In the Paystack dashboard, set the live webhook URL to `https://yourdomain/api/v1/billing/paystack/webhook`.

## 6. Check it

- `https://yourdomain/health` answers `{"ok":true}`.
- The first full sync starts within two minutes: *Workers & Pages → premierpredictz-web → Logs*, and *Workflows →
  premierpredictz-sync*. The retrain loads the whole results history into memory and has to fit in a Worker's 128 MB; it did
  with 139,000 results. To start a job by hand on Cloudflare:
  `npx wrangler workflows trigger premierpredictz-sync '{\"job\":\"retrain\"}'` (or `full`).
- Once the site is live, set `SYNC_ENABLED=false` in your local `.dev.vars`, so two computers do not share your
  provider quota.

## Operating

```powershell
npx wrangler tail                                   # live logs
npm run sync -- --remote --retrain                  # run a job by hand (also --catch-up, --odds, --prune --dry-run)
npm run db:migrate:remote; npm run cf:deploy        # ship a new version
```

**Backups.** D1 keeps 30 days of history (*Time Travel*):
`npx wrangler d1 time-travel restore premierpredictz --timestamp=<time>` rewinds the database. For a copy of your own, run
`npx wrangler d1 export premierpredictz --remote --output backup.sql` now and then, and keep it private. Images in R2 are not
covered by either.

## Before you apply to Google Ads (or AdSense)

Google treats betting-tips and odds sites as *gambling-promoting content*. It is allowed only for advertisers who apply for certification inside their Google Ads account, in countries Google lists, and the landing page must pass a review. Nothing here guarantees approval; Google decides. Get these right first:

0. **Pick the countries first.** Google certifies per country and your ads can only run in certified countries; you cannot apply for "all countries". When checked in December 2026, betting-tips and odds-comparison ("gambling-promoting content") sites were listed as allowed only in: United Kingdom (not Northern Ireland), Republic of Ireland, France, Portugal, Denmark, Greece, Romania, Serbia, Ukraine, Kenya, Mozambique, Colombia, Mexico, Peru and Argentina, some with extra licence or authorisation conditions (for example Kenya needs a letter of no objection from the Betting Control and Licensing Board). Countries such as Nigeria, Ghana, South Africa and the United States are not listed for this type of site. Re-check the list on Google's "Gambling and games" policy page before you apply, because it changes.
1. **Name the operator.** Set `NEXT_PUBLIC_OPERATOR_NAME`, `NEXT_PUBLIC_OPERATOR_ADDRESS` (and `NEXT_PUBLIC_OPERATOR_REGISTRATION` if you have one) and a real `NEXT_PUBLIC_CONTACT_EMAIL` in `apps/web/.env.production`, then redeploy. They appear in the footer, Contact page and the privacy policy.
2. **Use the live domain.** Apply with the real https domain (not localhost), with all pages loading, and make sure it is the same site Google will see.
3. **Have a lawyer read** the About, Disclaimer, Terms, Privacy and Responsible Gambling pages for the country you target.
4. **Do not hide anything from reviewers.** Showing Google a different page than visitors see (cloaking) gets accounts suspended.
5. **Never link to unlicensed bookmakers**, and if you add bookmaker links later, link only to operators licensed in the country you target and add the licensed-operators statement Google requires in the footer.
6. **If you add ads or analytics** later, add a cookie-consent banner (required for visitors in the EU and UK) and update the privacy policy.
7. **AdSense only:** it also needs an `ads.txt` file with your publisher id, and gambling-related content may receive fewer ads.
