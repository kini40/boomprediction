import { createWriteStream } from 'node:fs';
import { query } from '../src/server/db';
import { run } from './run';
import { EloBook } from '../src/server/lib/elo';
import { footballMarketConfidence } from '../src/server/lib/predictor';
import { getCalibration, RatingBook } from '../src/server/services/modelTraining';

/**
 * Writes one CSV row per finished match with the Poisson model's probabilities and extra signals (Elo, form, rest days),
 * every value computed only from results before that match's day, for offline machine-learning experiments.
 *   npx tsx scripts/ml-export.ts <out.csv> [--days=150]
 */
const DAY = 86_400_000;
const out = process.argv[2];
const days = Number((process.argv.find((a) => a.startsWith('--days=')) ?? '--days=150').split('=')[1]);
if (!out) throw new Error('usage: ml-export.ts <out.csv>');

interface G { t: number; gf: number; ga: number }
async function main() {
  const all = await query<{ league_ext: number; home_ext: number; away_ext: number; hg: number; ag: number; t: number }>(
    `SELECT league_ext, home_ext, away_ext, hg, ag, unixepoch(played_at) * 1000 AS t FROM training_results ORDER BY played_at`);
  const hist = new Map<number, G[]>();
  for (const r of all) {
    for (const [team, gf, ga] of [[r.home_ext, r.hg, r.ag], [r.away_ext, r.ag, r.hg]] as const) (hist.get(team) ?? hist.set(team, []).get(team)!).push({ t: r.t, gf, ga });
  }
  const before = (team: number, asOf: number, n: number) => {
    const g = hist.get(team) ?? []; let lo = 0, hi = g.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (g[mid].t < asOf) lo = mid + 1; else hi = mid; }
    return { recent: g.slice(Math.max(0, lo - n), lo), played14: g.slice(Math.max(0, lo - 10), lo).filter((x) => x.t > asOf - 14 * DAY).length };
  };
  const form = (team: number, asOf: number) => {
    const { recent, played14 } = before(team, asOf, 6);
    const r = recent.slice(-5);
    if (r.length < 3) return null;
    const pts = r.reduce((s, x) => s + (x.gf > x.ga ? 3 : x.gf === x.ga ? 1 : 0), 0) / r.length;
    return { pts, gf: r.reduce((s, x) => s + x.gf, 0) / r.length, ga: r.reduce((s, x) => s + x.ga, 0) / r.length,
      rest: Math.min(30, (asOf - recent[recent.length - 1].t) / DAY), played14 };
  };
  const cal = await getCalibration(true);
  const long = await RatingBook.load({ halfLifeDays: 200, prior: 8 });
  const short = await RatingBook.load({ halfLifeDays: 60, prior: 8 });
  const elo = EloBook.build(all.map((r) => ({ t: r.t, home: r.home_ext, away: r.away_ext, hg: r.hg, ag: r.ag })));
  const cutoff = Date.now() - days * DAY;
  const w = createWriteStream(out);
  w.write('t,league,hg,ag,xgh,xga,sxgh,sxga,ph,pd,pa,o15,o25,o35,btts,elo,eloh,eloa,fh_pts,fh_gf,fh_ga,fh_rest,fh_p14,fa_pts,fa_gf,fa_ga,fa_rest,fa_p14\n');
  let n = 0;
  for (const m of all) {
    if (m.t < cutoff || m.t > Date.now() - DAY) continue;
    const day = Math.floor(m.t / DAY) * DAY;
    const a = long.xg(m.home_ext, m.away_ext, day), b = short.xg(m.home_ext, m.away_ext, day);
    const d = elo.diff(m.home_ext, m.away_ext, day), fh = form(m.home_ext, day), fa = form(m.away_ext, day);
    if (!a || !b || d == null || !fh || !fa) continue;
    const c = footballMarketConfidence(a[0], a[1], cal.rho);
    w.write([m.t, m.league_ext, m.hg, m.ag, a[0], a[1], b[0], b[1], c.home_win, c.draw, c.away_win, c.over_1_5, c.over_2_5, c.over_3_5, c.btts_yes, d,
      elo.rating(m.home_ext, day), elo.rating(m.away_ext, day), fh.pts, fh.gf, fh.ga, fh.rest, fh.played14, fa.pts, fa.gf, fa.ga, fa.rest, fa.played14]
      .map((x) => (typeof x === 'number' ? +x.toFixed(4) : x)).join(',') + '\n');
    n++;
  }
  w.end();
  console.log(`${n} matches written to ${out}`);
}
run(main);
