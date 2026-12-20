# Getting links to Premier Predictz

Google ranks pages largely on who links to them. Competitive terms (for example "pronostic foot", difficulty 94) will not move on content alone. This is the work that has to be done by a person: send these, post these, and note what comes back.

## What to pitch

1. **The public track record** (`/history`): every tip, with the misses shown, broken down by market and league. Most tips sites hide their losses, which is the story.
2. **How the model works** (the Poisson model with Dixon-Coles correction): a plain-language explainer is useful to football-data bloggers and students.
3. **The weekend accumulator cards**, with the probability that all legs win printed next to the odds. Unusual and quotable.

## Who to ask (search for these, then write to a named person, not a generic address)

- Football-stats and betting-maths bloggers and newsletters: search "poisson football model blog", "expected goals blog", "football betting maths".
- Sports-betting forums and subreddits where members ask whether tipsters are genuine: answer helpfully, mention the track record where it is relevant and allowed by the forum rules. Do not post links in threads that forbid them.
- Local-language football and betting sites for each language we now have pages in (Italian, French, German, Polish, Spanish, Dutch): ask for a mention or a guest article that links the matching language page, for example `/it` for an Italian site.
- Sports-tipping directories and "best football prediction sites" listicles: ask to be included. Do not pay for placements that are not marked as sponsored.

Avoid link farms, bought links and comment spam. They get sites penalised and are not worth the risk.

## Profiles to set up (needs the owner's accounts)

Create these with the same name, logo and description, and link to the site from each:

- X, Facebook page (the Meta Pixel is already installed for it), Instagram, YouTube, Telegram channel, TikTok.
- Add the addresses to the site's footer once they exist (`CONTACT` in `src/lib/site.ts` already has fields for Facebook, Telegram, WhatsApp and X).

## Email templates

**1. Stats bloggers**

> Subject: A football tips model that publishes its misses
>
> Hi <name>,
>
> I read your piece on <their article> and thought you might find this interesting: Premier Predictz rates every match with a Poisson goals model (with the Dixon-Coles correction) and publishes every tip it has ever made, wins and losses, by market and league: https://premierpredictz.app/history
>
> If it is useful for a future piece, I am happy to share how the confidence figures are calibrated and how often each market has actually landed.
>
> Thanks,
> <name>

**2. Local-language sites** (adapt the language and link the matching page)

> Subject: Pronostici gratuiti con storico pubblico (esempio per il vostro sito)
>
> Buongiorno <name>,
>
> abbiamo creato una sezione in italiano con pronostici calcio basati su un modello statistico, con storico pubblico di tutti i risultati: https://premierpredictz.app/it
>
> Se volete citarla in un articolo o in una pagina di risorse, ne saremmo felici. Posso anche scrivere un contributo originale per il vostro sito.
>
> Grazie,
> <name>

**3. Listicles ("best football prediction sites")**

> Subject: Suggestion for your list of football prediction sites
>
> Hi <name>,
>
> Your list of football prediction sites is a useful resource. Premier Predictz might fit: free daily tips across 30+ leagues, a confidence figure on each, and a public record of every result: https://premierpredictz.app
>
> Happy to answer any questions for a write-up.
>
> Thanks,
> <name>

## Tracking

Keep a sheet with: site, contact, date sent, reply, link live (yes/no). In Search Console, the Links report shows which sites link to us once Google has found them.

## Legal note

Italy, France, Poland, Germany, Spain and the Netherlands all restrict gambling promotion, and some restrict promoting it to their residents at all. Have someone qualified check what applies before running paid outreach or advertising in those countries.
