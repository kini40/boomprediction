/**
 * Sample data for development: leagues, teams, matches (with AI predictions), standings,
 * scorers, blog posts and demo accounts. The standings/scorers/match numbers mirror the
 * Stitch design; replace with a real data feed before launch.
 *
 *   npm run seed            # local database only; refuses to run when NODE_ENV=production
 */
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { config } from '../src/server/env';
import { ahead, batch, DAY } from '../src/server/db';
import { remote, run } from './run';
import { evaluateMarket, MARKETS, type Market } from '../src/server/lib/markets';
import { footballMarketConfidence, pickSelectedMarket, twoWayConfidence } from '../src/server/lib/predictor';
import { makeExcerpt, readMinutes, sanitizeArticleHtml } from '../src/server/lib/sanitize';

// ---------------------------------------------------------------- helpers
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261210);
function poisson(lambda: number) {
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= rng(); } while (p > L);
  return k - 1;
}
const PALETTE: [string, string][] = [
  ['#B91C1C', '#FFFFFF'], ['#1D4ED8', '#FACC15'], ['#047857', '#FFFFFF'], ['#7C3AED', '#F3F4F6'],
  ['#0F766E', '#FDE68A'], ['#9A3412', '#FED7AA'], ['#1E40AF', '#FFFFFF'], ['#BE123C', '#F3F4F6'],
];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const colorsFor = (name: string) => PALETTE[hash(name) % PALETTE.length];

const SPECIAL: Record<string, [string, string]> = {
  Chelsea: ['#1D4ED8', '#FFFFFF'], 'AS Roma': ['#991B1B', '#FBBF24'], 'FC Barcelona': ['#1E3A8A', '#DC2626'],
  'Sevilla FC': ['#DC2626', '#FFFFFF'], 'Man City': ['#38BDF8', '#FFFFFF'], 'Real Madrid': ['#F3F4F6', '#1D4ED8'],
  Juventus: ['#111827', '#F3F4F6'], 'AC Milan': ['#B91C1C', '#111827'], Brazil: ['#15803D', '#FACC15'],
  Spain: ['#B91C1C', '#FBBF24'], 'LA Lakers': ['#6D28D9', '#FBBF24'], 'Boston Celtics': ['#15803D', '#FFFFFF'],
  Liverpool: ['#B91C1C', '#FFFFFF'], Arsenal: ['#DC2626', '#FFFFFF'], 'Bayern Munich': ['#DC2626', '#1D4ED8'],
  'Inter Milan': ['#1D4ED8', '#111827'], Napoli: ['#38BDF8', '#FFFFFF'], PSG: ['#1E3A8A', '#DC2626'],
};

const LEAGUES = [
  { slug: 'epl', name: 'Premier League', sport: 'football', country: 'England', top5: true },
  { slug: 'laliga', name: 'LaLiga', sport: 'football', country: 'Spain', top5: true },
  { slug: 'seriea', name: 'Serie A', sport: 'football', country: 'Italy', top5: true },
  { slug: 'bundesliga', name: 'Bundesliga', sport: 'football', country: 'Germany', top5: true },
  { slug: 'ligue1', name: 'Ligue 1', sport: 'football', country: 'France', top5: true },
  { slug: 'ucl', name: 'UEFA Champions League', sport: 'football', country: null, top5: false },
  { slug: 'intl', name: 'International', sport: 'football', country: null, top5: false },
  { slug: 'nba', name: 'NBA', sport: 'basketball', country: 'USA', top5: false },
  { slug: 'atp', name: 'ATP Tour', sport: 'tennis', country: null, top5: false },
  { slug: 'mlb', name: 'MLB', sport: 'baseball', country: 'USA', top5: false },
  { slug: 'ipl', name: 'IPL', sport: 'cricket', country: 'India', top5: false },
  { slug: 'ufc', name: 'UFC', sport: 'mma', country: null, top5: false },
];

// [club, played, goalDiff, points]  (design values)
const STANDINGS: Record<string, [string, number, number, number][]> = {
  epl: [['Liverpool', 24, 34, 57], ['Arsenal', 24, 27, 50], ['Nottm Forest', 24, 13, 47], ['Chelsea', 24, 16, 43], ['Man City', 24, 13, 41]],
  laliga: [['Real Madrid', 23, 29, 50], ['Atletico', 23, 23, 49], ['FC Barcelona', 23, 35, 48], ['Athletic Club', 23, 15, 44], ['Villarreal', 23, 12, 40]],
  seriea: [['Napoli', 24, 22, 55], ['Inter Milan', 24, 34, 54], ['Atalanta', 24, 25, 50], ['Lazio', 24, 14, 45], ['Juventus', 24, 19, 43]],
  bundesliga: [['Bayern Munich', 21, 45, 54], ['Leverkusen', 21, 22, 46], ['E. Frankfurt', 21, 18, 39], ['RB Leipzig', 21, 7, 36], ['Stuttgart', 21, 7, 35]],
  ligue1: [['PSG', 21, 38, 53], ['Marseille', 21, 20, 43], ['Nice', 21, 15, 37], ['Monaco', 21, 14, 37], ['Lille', 21, 12, 35]],
};
// [player, club, goals, assists]
const SCORERS: Record<string, [string, string, number, number][]> = {
  epl: [['M. Salah', 'Liverpool', 21, 13], ['E. Haaland', 'Man City', 19, 2], ['A. Isak', 'Newcastle', 17, 5], ['C. Palmer', 'Chelsea', 14, 6]],
  laliga: [['R. Lewandowski', 'FC Barcelona', 19, 2], ['K. Mbappe', 'Real Madrid', 16, 3], ['Raphinha', 'FC Barcelona', 13, 7], ['A. Budimir', 'Osasuna', 12, 2]],
  seriea: [['M. Retegui', 'Atalanta', 20, 3], ['M. Thuram', 'Inter Milan', 14, 4], ['M. Kean', 'Fiorentina', 13, 2], ['A. Lookman', 'Atalanta', 10, 5]],
  bundesliga: [['H. Kane', 'Bayern Munich', 21, 6], ['O. Marmoush', 'E. Frankfurt', 15, 9], ['P. Schick', 'Leverkusen', 14, 1], ['T. Kleindienst', 'Gladbach', 13, 4]],
  ligue1: [['O. Dembele', 'PSG', 16, 4], ['M. Greenwood', 'Marseille', 13, 3], ['J. David', 'Lille', 12, 2], ['B. Barcola', 'PSG', 11, 6]],
};

function wdl(played: number, points: number) {
  let best = { w: 0, d: 0, l: 0, score: Infinity };
  for (let d = points % 3; d <= played; d += 3) {
    const w = (points - d) / 3, l = played - w - d;
    if (l < 0) continue;
    const score = Math.abs(d - played * 0.22);
    if (score < best.score) best = { w, d, l, score };
  }
  return best;
}

const MINUTE = 60_000, HOUR = 3_600_000;
const now = Date.now();
const at = (offsetMs: number) => new Date(now + offsetMs).toISOString();

/** One statement with $1-style placeholders; returns the rows. */
async function sql(text: string, params: unknown[] = []): Promise<any[]> {
  const [res] = await batch([[text.replace(/\$(\d+)/g, '?$1'), params]]);
  return res.rows;
}

// ---------------------------------------------------------------- seed
async function main() {
  if (config.isProd || remote) {
    console.error('Refusing to seed demo data on a production or remote database.');
    process.exit(1);
  }
  await batch(['ai_messages', 'ai_conversations', 'bookmarks', 'post_reads', 'post_matches', 'posts', 'scorers', 'standings',
    'match_stats', 'match_lineups', 'match_events', 'match_predictions', 'matches', 'teams', 'leagues']
    .map((t) => [`DELETE FROM ${t}`]));

  // leagues
  const leagueId = new Map<string, number>();
  for (const [i, l] of LEAGUES.entries()) {
    const r = await sql(
      `INSERT INTO leagues (slug, name, sport, country, is_top5, sort_order) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [l.slug, l.name, l.sport, l.country, l.top5, i]);
    leagueId.set(l.slug, r[0].id);
  }
  const leagueSport = new Map(LEAGUES.map((l) => [l.slug, l.sport]));

  // teams (lazy upsert)
  const teamId = new Map<string, number>();
  async function team(name: string, league: string | null, sport = 'football') {
    const key = `${sport}:${name}`;
    const have = teamId.get(key);
    if (have) return have;
    const [c1, c2] = SPECIAL[name] ?? colorsFor(name);
    const r = await sql(
      `INSERT INTO teams (name, short_name, sport, color_primary, color_secondary, league_id)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (name, sport) WHERE ext_id IS NULL DO UPDATE SET name = excluded.name RETURNING id`,
      [name, name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(), sport, c1, c2, league ? leagueId.get(league) : null]);
    teamId.set(key, r[0].id);
    return r[0].id as number;
  }

  // standings + scorers
  for (const [slug, rows] of Object.entries(STANDINGS)) {
    for (const [club, played, gd, pts] of rows) {
      const { w, d, l } = wdl(played, pts);
      const gf = Math.round(played * 1.3 + gd * 0.6), ga = gf - gd;
      await sql(
        `INSERT INTO standings (league_id, team_id, played, won, drawn, lost, goals_for, goals_against, points)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [leagueId.get(slug), await team(club, slug), played, w, d, l, gf, ga, pts]);
    }
  }
  for (const [slug, rows] of Object.entries(SCORERS)) {
    for (const [player, club, goals, assists] of rows) {
      await sql(
        `INSERT INTO scorers (league_id, player_name, team_id, goals, assists) VALUES ($1,$2,$3,$4,$5)`,
        [leagueId.get(slug), player, await team(club, slug), goals, assists]);
    }
  }

  // matches ------------------------------------------------------------
  interface Spec {
    key: string; league: string; home: string; away: string; offset: number;
    status: 'upcoming' | 'live' | 'ended'; clock?: string; hs?: number; as?: number;
    tip?: [Market, number]; xg?: [number, number]; rating?: number;
    events?: [('home' | 'away'), string, string, string][];
  }
  const featured: Spec[] = [
    { key: 'chelsea-roma', league: 'epl', home: 'Chelsea', away: 'AS Roma', offset: -26 * HOUR, status: 'ended',
      clock: 'FT · 90:00', hs: 1, as: 2, tip: ['away_or_draw', 74], xg: [1.5, 1.2],
      events: [['home', "30'", 'goal', 'Palmer'], ['home', "55'", 'yellow', 'Caicedo'], ['away', "30'", 'goal', 'Dybala'],
        ['away', "45+2'", 'goal', 'Dybala'], ['away', "78'", 'red', 'Mancini']] },
    { key: 'barca-sevilla', league: 'laliga', home: 'FC Barcelona', away: 'Sevilla FC', offset: -68 * MINUTE, status: 'live',
      clock: 'Live · 68:00', hs: 1, as: 2, tip: ['over_2_5', 78], xg: [2.1, 1.3] },
    { key: 'lakers-celtics', league: 'nba', home: 'LA Lakers', away: 'Boston Celtics', offset: -100 * MINUTE, status: 'live',
      clock: 'Q4 · 04:12', hs: 104, as: 98, tip: ['home_win', 68], rating: 0.75 },
    { key: 'city-madrid', league: 'ucl', home: 'Man City', away: 'Real Madrid', offset: 3 * HOUR, status: 'upcoming',
      tip: ['home_or_draw', 71], xg: [1.8, 1.4] },
    { key: 'juve-milan', league: 'seriea', home: 'Juventus', away: 'AC Milan', offset: -30 * HOUR, status: 'ended',
      clock: 'FT · 90:00', hs: 0, as: 1, tip: ['over_1_5', 82], xg: [1.4, 1.3] },
    { key: 'brazil-spain', league: 'intl', home: 'Brazil', away: 'Spain', offset: -52 * HOUR, status: 'ended',
      clock: 'FT · 90:00', hs: 1, as: 2, tip: ['away_win', 68], xg: [1.2, 1.7],
      events: [['away', "21'", 'goal', 'Pedri'], ['home', "45+2'", 'goal', 'Vinicius Jr.'], ['away', "64'", 'goal', 'Lamine Yamal']] },
    { key: 'bayern-barca', league: 'ucl', home: 'Bayern Munich', away: 'FC Barcelona', offset: 3 * HOUR, status: 'upcoming',
      tip: ['home_win', 70], xg: [2.2, 1.3] },
    { key: 'liv-che', league: 'epl', home: 'Liverpool', away: 'Chelsea', offset: 5 * HOUR, status: 'upcoming',
      tip: ['draw', 55], xg: [1.5, 1.3] },
    { key: 'napoli-inter', league: 'seriea', home: 'Napoli', away: 'Inter Milan', offset: 30 * HOUR, status: 'upcoming', xg: [1.3, 1.5] },
    { key: 'ars-city', league: 'epl', home: 'Arsenal', away: 'Man City', offset: 52 * HOUR, status: 'upcoming', xg: [1.7, 1.6] },
    { key: 'psg-marseille', league: 'ligue1', home: 'PSG', away: 'Marseille', offset: 28 * HOUR, status: 'upcoming', xg: [2.4, 1.0] },
    { key: 'djokovic-alcaraz', league: 'atp', home: 'N. Djokovic', away: 'C. Alcaraz', offset: 6 * HOUR, status: 'upcoming', rating: -0.3 },
    { key: 'yankees-redsox', league: 'mlb', home: 'NY Yankees', away: 'Boston Red Sox', offset: 9 * HOUR, status: 'upcoming', rating: 0.4 },
    { key: 'mumbai-chennai', league: 'ipl', home: 'Mumbai Indians', away: 'Chennai Super Kings', offset: -20 * HOUR, status: 'ended',
      clock: 'Chennai won by 4 runs', hs: 172, as: 176, tip: ['home_win', 61], rating: 0.45 },
    { key: 'makhachev-tsarukyan', league: 'ufc', home: 'I. Makhachev', away: 'A. Tsarukyan', offset: 40 * HOUR, status: 'upcoming', rating: 0.9 },
  ];

  // ~36 settled football matches from the last four weeks (genuinely simulated, so accuracy is computed, not invented)
  const top5 = ['epl', 'laliga', 'seriea', 'bundesliga', 'ligue1'] as const;
  const history: Spec[] = [];
  for (let i = 0; i < 36; i++) {
    const slug = top5[i % 5];
    const clubs = STANDINGS[slug];
    const hi = Math.floor(rng() * clubs.length);
    let ai = Math.floor(rng() * clubs.length);
    if (ai === hi) ai = (ai + 1) % clubs.length;
    const strength = (idx: number) => 1.9 - idx * 0.14;
    const hx = Math.max(0.6, 0.95 + (strength(hi) - strength(ai)) * 0.35 + 0.25 + rng() * 0.3);
    const ax = Math.max(0.5, 0.85 + (strength(ai) - strength(hi)) * 0.35 + rng() * 0.3);
    history.push({
      key: `hist-${i}`, league: slug, home: clubs[hi][0], away: clubs[ai][0],
      offset: -(36 + i * 18 + Math.floor(rng() * 8)) * HOUR, status: 'ended', clock: 'FT · 90:00',
      hs: poisson(hx), as: poisson(ax), xg: [hx, ax],
    });
  }

  const matchIds = new Map<string, string>();
  for (const s of [...featured, ...history]) {
    const sport = leagueSport.get(s.league)!;
    const home = await team(s.home, s.league, sport), away = await team(s.away, s.league, sport);
    let conf: Partial<Record<Market, number>>;
    if (sport === 'football') conf = footballMarketConfidence(...(s.xg ?? [1.4, 1.2]));
    else conf = twoWayConfidence(s.rating ?? 0);
    let selected: Market, confidence: number;
    if (s.tip) { [selected, confidence] = s.tip; conf[selected] = confidence; }
    else { selected = pickSelectedMarket(conf); confidence = conf[selected]!; }

    const outcome = s.status === 'ended' && s.hs != null && s.as != null
      ? (evaluateMarket(selected, s.hs, s.as) ? 'won' : 'lost') : 'pending';
    const m = await sql(
      `INSERT INTO matches (sport, league_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, clock, tip_outcome)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [sport, leagueId.get(s.league), home, away, at(s.offset), s.status, s.hs ?? null, s.as ?? null, s.clock ?? null, outcome]);
    const id = m[0].id as string;
    matchIds.set(s.key, id);
    for (const [market, c] of Object.entries(conf) as [Market, number][]) {
      await sql(
        `INSERT INTO match_predictions (match_id, market, confidence, is_selected) VALUES ($1,$2,$3,$4)`,
        [id, market, c, market === selected]);
    }
    for (const [i, [side, minute, kind, player]] of (s.events ?? []).entries()) {
      await sql(
        `INSERT INTO match_events (match_id, side, minute, kind, player, sort) VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, side, minute, kind, player, i]);
    }
  }
  void MARKETS;

  // match-center extras for Brazil v Spain
  const bs = matchIds.get('brazil-spain')!;
  const P = (n: number, name: string) => ({ number: n, name });
  await sql(`INSERT INTO match_lineups (match_id, side, formation, players) VALUES ($1,'home','4-3-3',$2),($1,'away','4-2-3-1',$3)`, [
    bs,
    JSON.stringify([P(1, 'Alisson'), P(2, 'Danilo'), P(4, 'Marquinhos'), P(3, 'Militao'), P(6, 'Sandro'),
      P(5, 'Casemiro'), P(8, 'Guimaraes'), P(18, 'Paqueta'), P(11, 'Raphinha'), P(9, 'Richarlison'), P(7, 'Vinicius Jr.')]),
    JSON.stringify([P(23, 'Unai Simon'), P(2, 'Carvajal'), P(3, 'Le Normand'), P(14, 'Laporte'), P(24, 'Cucurella'),
      P(16, 'Rodri'), P(18, 'Zubimendi'), P(17, 'N. Williams'), P(20, 'Pedri'), P(19, 'Yamal'), P(7, 'Morata')]),
  ]);
  for (const [i, [label, h, a, pct]] of ([['Ball Possession', 48, 52, true], ['Shots on Target', 5, 7, false], ['Corner Kicks', 4, 6, false]] as const).entries()) {
    await sql(`INSERT INTO match_stats (match_id, label, home_value, away_value, is_percent, sort) VALUES ($1,$2,$3,$4,$5,$6)`,
      [bs, label, h, a, pct, i]);
  }

  // users --------------------------------------------------------------
  const pw = (v: string) => bcrypt.hash(v, config.BCRYPT_ROUNDS);
  const demo = [
    { name: 'Admin', email: 'admin@premierpredictz.test', password: 'AdminPass123!', role: 'admin', pro: false },
    { name: 'Wade Warren', email: 'wade@premierpredictz.test', password: 'ProUser123!', role: 'user', pro: true },
    { name: 'Elena Rostova', email: 'elena@premierpredictz.test', password: 'FreeUser123!', role: 'user', pro: false },
  ];
  const userIds: string[] = [];
  for (const u of demo) {
    const r = await sql(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,$4)
       ON CONFLICT ((lower(email))) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, password_hash = EXCLUDED.password_hash
       RETURNING id`, [u.name, u.email, await pw(u.password), u.role]);
    userIds.push(r[0].id);
    if (u.pro) {
      await sql(
        `INSERT INTO subscriptions (user_id, plan_interval, status, source, current_period_end)
         VALUES ($1,'yearly','active','admin', $2)
         ON CONFLICT (user_id) DO UPDATE SET status='active', source='admin', current_period_end = $2`,
        [r[0].id, ahead(365 * DAY)]);
    }
  }

  // blog posts ---------------------------------------------------------
  // Served as static files by the dev server (the folder is git-ignored).
  const seedDir = path.resolve(__dirname, '../public/uploads/seed');
  fs.mkdirSync(seedDir, { recursive: true });
  const cover = (name: string, c1: string, c2: string) => {
    fs.writeFileSync(path.join(seedDir, `${name}.svg`),
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect width="640" height="360" fill="url(#g)"/>
<g fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="3"><rect x="40" y="30" width="560" height="300" rx="8"/><line x1="320" y1="30" x2="320" y2="330"/><circle cx="320" cy="180" r="56"/><rect x="40" y="110" width="90" height="140"/><rect x="510" y="110" width="90" height="140"/></g></svg>`);
    return `/uploads/seed/${name}.svg`;
  };
  const c1 = cover('press', '#7C2D12', '#0B0B0D'), c2 = cover('model', '#1E1B4B', '#0F766E'),
    c3 = cover('serie-a', '#1E3A8A', '#0B0B0D'), c4 = cover('bundesliga', '#7F1D1D', '#0B0B0D'),
    xg = cover('xg-map', '#134E4A', '#0B0B0D');

  const posts = [
    { title: "Why Arsenal's High Press Unlocks Over 2.5 Value", category: 'Tactical Analysis', status: 'published', cover: c1, ago: 2 * HOUR,
      metrics: [{ label: 'PPDA', value: '7.4', tone: 'primary' }, { label: 'Turnovers', value: '11.2', tone: 'default' }, { label: 'Break xG', value: '0.68', tone: 'success' }],
      related: ['barca-sevilla', 'city-madrid'],
      body: `<p>Arsenal's PPDA (Passes Allowed Per Defensive Action) has dropped to <strong>7.4</strong> over their last five Premier League fixtures, creating high-value transition shots inside the penalty area.</p>
<blockquote>When both sides maintain a defensive line above 44 meters, our Monte Carlo model projects a 78% probability for Over 2.5 Goals.</blockquote>
<h2>AI Simulation &amp; Shot Zone Map</h2>
<p>Across 10,000 simulated match states, wide half-space overloads generate 2.14 combined expected goals before the 75th minute, reinforcing Over 2.5 Goals as the highest-EV market.</p>
<figure><img src="${xg}" alt="Premier Predictz AI expected goals zone probability map"><figcaption>Fig 1. Half-space expected goals (xG) density across 10,000 Monte Carlo simulations.</figcaption></figure>` },
    { title: 'How Our xG Model Calibrates Double Chance Picks', category: 'AI Model Insights', status: 'published', cover: c2, ago: 26 * HOUR,
      metrics: [], related: ['city-madrid'],
      body: `<p>Double chance markets (1X and X2) look safe, but a pick is only worth publishing when the model's probability is well calibrated.</p>
<h2>How calibration works</h2>
<ul><li>Every match is simulated 10,000 times from team expected goals.</li><li>Probabilities are compared with settled results to measure the Brier score.</li><li>Markets that drift out of calibration are down-weighted until they recover.</li></ul>
<p>Picks are analytical suggestions, never guarantees.</p>` },
    { title: 'Serie A Top-Four Race: Inter vs Napoli Breakdown', category: 'Match Preview', status: 'draft', cover: c3, ago: 4 * HOUR,
      metrics: [], related: ['napoli-inter'],
      body: `<p>Draft: lineup notes and expected-goals split for the weekend's top-four swing match.</p>` },
    { title: 'Bundesliga Expected Goals & Top Scorers Watch', category: 'League Roundup', status: 'published', cover: c4, ago: 72 * HOUR,
      metrics: [], related: [],
      body: `<p>Bayern Munich lead the table, and the scoring race behind <strong>H. Kane</strong> is tight.</p>
<h2>Scorers to watch</h2><ul><li>H. Kane (Bayern Munich)</li><li>O. Marmoush (E. Frankfurt)</li><li>P. Schick (Leverkusen)</li></ul>` },
  ];
  const slugs: string[] = [];
  for (const p of posts) {
    const html = sanitizeArticleHtml(p.body);
    const slug = p.title.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
    slugs.push(slug);
    const r = await sql(
      `INSERT INTO posts (slug, title, category, status, excerpt, cover_url, body_html, metrics, read_minutes,
         author_id, author_name, author_title, published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Marcus Vance','Lead Tactical Analyst · Premier Predictz AI', $11) RETURNING id`,
      [slug, p.title, p.category, p.status, makeExcerpt(html), p.cover, html, JSON.stringify(p.metrics),
        Math.max(readMinutes(html), p.status === 'published' ? 4 : 1), userIds[0], p.status === 'published' ? at(-p.ago) : null]);
    for (const [i, k] of p.related.entries()) {
      await sql('INSERT INTO post_matches (post_id, match_id, sort) VALUES ($1,$2,$3)', [r[0].id, matchIds.get(k), i]);
    }
    if (p.status === 'published') {
      for (const uid of userIds.slice(1)) await sql('INSERT INTO post_reads (post_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [r[0].id, uid]);
    }
  }

  console.log('Seeded. Demo accounts:');
  for (const u of demo) console.log(`  ${u.role.padEnd(5)} ${u.email}  /  ${u.password}${u.pro ? '   (Pro)' : ''}`);
}

run(main);
