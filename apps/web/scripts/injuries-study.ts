import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ago, DAY as DAY_MS, query } from '../src/server/db';
import { run } from './run';
import { config } from '../src/server/env';
import { RatingBook, getCalibration } from '../src/server/services/modelTraining';

/**
 * Does the injury list tell us something the ratings do not? For finished matches, compares each side's goals with what
 * the model expected, split by how many players were listed as missing.
 *   npx tsx scripts/injuries-study.ts [--days=75]
 */
const DAY = 86_400_000;
const days = Number((process.argv.find((a) => a.startsWith('--days=')) ?? '--days=75').split('=')[1]);
const CACHE = '.data/injuries-history.json';
interface Inj { team: number; league: number; fixture: number; type: string; player: number }
const cache: Record<string, Inj[]> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

async function fetchDay(date: string): Promise<Inj[]> {
  const res = await fetch(`https://v3.football.api-sports.io/injuries?date=${date}`, { headers: { 'x-apisports-key': config.API_FOOTBALL_KEY! } });
  const j: any = await res.json();
  const err = Array.isArray(j.errors) ? j.errors : Object.values(j.errors ?? {});
  if (!res.ok || err.length) throw new Error(`injuries ${date}: ${res.status} ${JSON.stringify(j.errors)}`);
  return (j.response ?? []).map((r: any) => ({ team: r.team.id, league: r.league.id, fixture: r.fixture.id, type: r.player.type, player: r.player.id }));
}

async function main() {
  mkdirSync('.data', { recursive: true });
  let requests = 0;
  for (let d = days; d >= 1; d--) {
    const date = iso(Date.now() - d * DAY);
    if (cache[date]) continue;
    cache[date] = await fetchDay(date); requests++;
    if (requests % 10 === 0) writeFileSync(CACHE, JSON.stringify(cache));
  }
  writeFileSync(CACHE, JSON.stringify(cache));
  console.log(`injury lists for ${Object.keys(cache).length} days (${requests} requests this run)`);

  const rows = await query<{ league_ext: number; home_ext: number; away_ext: number; hg: number; ag: number; t: number }>(
    `SELECT league_ext, home_ext, away_ext, hg, ag, unixepoch(played_at) * 1000 AS t FROM training_results
      WHERE played_at > ? AND played_at < ?`, [ago(days * DAY_MS), ago(DAY_MS)]);
  // a competition counts as covered when the feed lists injuries on most of its match days
  const matchDays = new Map<number, Set<string>>(), injDays = new Map<number, Set<string>>();
  for (const r of rows) (matchDays.get(r.league_ext) ?? matchDays.set(r.league_ext, new Set()).get(r.league_ext)!).add(iso(r.t));
  const missing = new Map<string, { out: number; doubt: number }>(); // `${team}:${date}`
  for (const [date, list] of Object.entries(cache)) for (const i of list) {
    (injDays.get(i.league) ?? injDays.set(i.league, new Set()).get(i.league)!).add(date);
    const k = `${i.team}:${date}`; const m = missing.get(k) ?? { out: 0, doubt: 0 };
    if (i.type === 'Missing Fixture') m.out++; else m.doubt++;
    missing.set(k, m);
  }
  const covered = new Set([...matchDays].filter(([lg, ds]) => (injDays.get(lg)?.size ?? 0) >= 0.5 * ds.size).map(([lg]) => lg));
  console.log(`${covered.size} of ${matchDays.size} competitions have injury lists on most match days`);

  const book = await RatingBook.load(); const cal = await getCalibration();
  void cal;
  const obs: { own: number; opp: number; resid: number }[] = [];
  for (const r of rows) {
    if (!covered.has(r.league_ext)) continue;
    const xg = book.xg(r.home_ext, r.away_ext, Math.floor(r.t / DAY) * DAY);
    if (!xg) continue;
    const date = iso(r.t);
    const h = missing.get(`${r.home_ext}:${date}`)?.out ?? 0, a = missing.get(`${r.away_ext}:${date}`)?.out ?? 0;
    obs.push({ own: h, opp: a, resid: r.hg - xg[0] }, { own: a, opp: h, resid: r.ag - xg[1] });
  }
  console.log(`${obs.length / 2} matches analysed (two team-games each)\n`);
  const band = (n: number) => (n === 0 ? '0' : n <= 2 ? '1-2' : n <= 4 ? '3-4' : '5+');
  for (const [name, f] of [['own players missing', (o: typeof obs[0]) => o.own], ['opponent players missing', (o: typeof obs[0]) => o.opp]] as const) {
    console.log(`goals scored minus expected, by ${name}`);
    for (const b of ['0', '1-2', '3-4', '5+']) {
      const g = obs.filter((o) => band(f(o)) === b); if (!g.length) continue;
      const mean = g.reduce((s, o) => s + o.resid, 0) / g.length;
      const sd = Math.sqrt(g.reduce((s, o) => s + (o.resid - mean) ** 2, 0) / g.length);
      console.log(`  ${b.padEnd(4)} n=${String(g.length).padStart(6)}  mean ${mean >= 0 ? '+' : ''}${mean.toFixed(3)}  (±${(1.96 * sd / Math.sqrt(g.length)).toFixed(3)})`);
    }
  }
  // pooled least squares: resid = a + b1*own + b2*opp
  const n = obs.length, sx = (f: (o: typeof obs[0]) => number) => obs.reduce((s, o) => s + f(o), 0);
  const mO = sx((o) => o.own) / n, mP = sx((o) => o.opp) / n, mY = sx((o) => o.resid) / n;
  const cOO = sx((o) => (o.own - mO) ** 2), cPP = sx((o) => (o.opp - mP) ** 2), cOP = sx((o) => (o.own - mO) * (o.opp - mP));
  const cOY = sx((o) => (o.own - mO) * (o.resid - mY)), cPY = sx((o) => (o.opp - mP) * (o.resid - mY));
  const det = cOO * cPP - cOP ** 2, b1 = (cPP * cOY - cOP * cPY) / det, b2 = (cOO * cPY - cOP * cOY) / det;
  const a0 = mY - b1 * mO - b2 * mP;
  const sse = sx((o) => (o.resid - a0 - b1 * o.own - b2 * o.opp) ** 2), s2 = sse / (n - 3);
  const se1 = Math.sqrt(s2 * cPP / det), se2 = Math.sqrt(s2 * cOO / det);
  console.log(`\neach extra player missing from a side changes that side's goals by ${b1.toFixed(4)} (±${(1.96 * se1).toFixed(4)})`);
  console.log(`each extra player missing from the opponent changes this side's goals by ${b2 >= 0 ? '+' : ''}${b2.toFixed(4)} (±${(1.96 * se2).toFixed(4)})`);
}
run(main);
