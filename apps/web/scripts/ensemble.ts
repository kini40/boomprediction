import { ago, DAY as DAY_MS, iso, query } from '../src/server/db';
import { run } from './run';
import { EloBook, splitGoals } from '../src/server/lib/elo';
import { MARKETS, evaluateMarket, type GoalMarket, type Market } from '../src/server/lib/markets';
import { footballMarketConfidence } from '../src/server/lib/predictor';
import { getCalibration, RatingBook } from '../src/server/services/modelTraining';

/**
 * Compares independent statistical models and their blend on finished matches, each predicted as the app would have
 * (only results from before that day). Weights are fitted on the older part of the window, scored on the newest part.
 *   npx tsx scripts/ensemble.ts [--days=75] [--holdout=25]
 */
const DAY = 86_400_000;
const arg = (n: string, d: number) => Number((process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=')[1]);
const days = arg('days', 75), holdout = arg('holdout', 25);

type Conf = Record<GoalMarket, number>;
/** The markets the goals model alone can settle (not first-half or corner markets). */
const SCORED = MARKETS.filter((m): m is GoalMarket => !m.startsWith('corners_') && !m.startsWith('ht_'));
interface Row { t: number; hg: number; ag: number; models: Conf[] }

const brier = (rows: Row[], w: number[]) => {
  let s = 0;
  for (const r of rows) for (const mk of SCORED) {
    const p = r.models.reduce((a, c, i) => a + w[i] * c[mk], 0) / 100;
    s += (p - +!!evaluateMarket(mk, r.hg, r.ag)) ** 2;
  }
  return s / (rows.length * MARKETS.length);
};

async function main() {
  const matches = await query<{ home_ext: number; away_ext: number; hg: number; ag: number; t: number }>(
    `SELECT home_ext, away_ext, hg, ag, unixepoch(played_at) * 1000 AS t FROM training_results
      WHERE played_at > ? AND played_at < ? ORDER BY played_at`, [ago(days * DAY_MS), iso()]);
  const all = await query<{ home_ext: number; away_ext: number; hg: number; ag: number; t: number }>(
    `SELECT home_ext, away_ext, hg, ag, unixepoch(played_at) * 1000 AS t FROM training_results ORDER BY played_at`);
  const cal = await getCalibration(true);
  const long = await RatingBook.load({ halfLifeDays: 200, prior: 8 });
  const short = await RatingBook.load({ halfLifeDays: 60, prior: 8 });
  const elo = EloBook.build(all.map((r) => ({ t: r.t, home: r.home_ext, away: r.away_ext, hg: r.hg, ag: r.ag })));
  console.log(`${matches.length} matches in the last ${days} days; ${all.length} results behind the ratings`);

  const build = (scale: number) => {
    const rows: Row[] = [];
    for (const m of matches) {
      const day = Math.floor(m.t / DAY) * DAY;
      const a = long.xg(m.home_ext, m.away_ext, day), b = short.xg(m.home_ext, m.away_ext, day);
      const d = elo.diff(m.home_ext, m.away_ext, day);
      if (!a || !b || d == null) continue;
      const c = splitGoals(a[0] + a[1], d, scale);
      rows.push({ t: m.t, hg: m.hg, ag: m.ag, models: [
        footballMarketConfidence(a[0], a[1], cal.rho), footballMarketConfidence(b[0], b[1], cal.rho), footballMarketConfidence(c[0], c[1], cal.rho)] });
    }
    return rows;
  };

  // pick the Elo strength on the older part
  const cut = Date.now() - holdout * DAY;
  let bestScale = 0.0008, bestScore = Infinity;
  for (const scale of [0.0018, 0.0025, 0.0035, 0.005, 0.007]) {
    const train = build(scale).filter((r) => r.t < cut);
    const s = brier(train, [0, 0, 1]);
    console.log(`  elo scale ${scale}: train Brier ${s.toFixed(5)}`);
    if (s < bestScore) { bestScore = s; bestScale = scale; }
  }
  const rows = build(bestScale), train = rows.filter((r) => r.t < cut), test = rows.filter((r) => r.t >= cut);
  console.log(`\nelo scale ${bestScale}; ${train.length} matches to fit weights, ${test.length} held-out (newest ${holdout} days)`);

  let best = { w: [1, 0, 0], s: Infinity };
  for (let i = 0; i <= 10; i++) for (let j = 0; i + j <= 10; j++) {
    const w = [i / 10, j / 10, (10 - i - j) / 10], s = brier(train, w);
    if (s < best.s) best = { w, s };
  }
  console.log('model                          train     held-out');
  const line = (name: string, w: number[]) => console.log(`${name.padEnd(28)} ${brier(train, w).toFixed(5)}   ${brier(test, w).toFixed(5)}`);
  line('A  Poisson, 200-day memory', [1, 0, 0]);
  line('B  Poisson,  60-day memory', [0, 1, 0]);
  line('C  Elo split of A total', [0, 0, 1]);
  line('equal blend', [1 / 3, 1 / 3, 1 / 3]);
  line(`fitted blend ${best.w.join('/')}`, best.w);
  const gain = brier(test, [1, 0, 0]) - brier(test, best.w);
  console.log(`\nheld-out Brier gain of the fitted blend over A: ${gain.toFixed(5)} (${((gain / brier(test, [1, 0, 0])) * 100).toFixed(2)}%)`);

  // tip hit rate on held-out: top 1X2-or-total market by simple confidence >= 65
  const hit = (w: number[]) => {
    let n = 0, won = 0;
    for (const r of test) for (const mk of SCORED) {
      const p = r.models.reduce((a, c, i) => a + w[i] * c[mk], 0);
      if (p >= 70) { n++; won += +!!evaluateMarket(mk, r.hg, r.ag); }
    }
    return `${n} calls at >=70%, hit ${(100 * won / n).toFixed(1)}%`;
  };
  console.log('A     :', hit([1, 0, 0])); console.log('blend :', hit(best.w));
}
run(main);
