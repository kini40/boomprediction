import { ago, DAY as DAY_MS, iso, query } from '../src/server/db';
import { run } from './run';
import { MARKETS, evaluateMarket, type GoalMarket } from '../src/server/lib/markets';
import { footballMarketConfidence } from '../src/server/lib/predictor';
import { getCalibration, RatingBook } from '../src/server/services/modelTraining';

/**
 * Picks the rating settings by predicting finished matches of the last N days exactly as the app would have (ratings
 * from results before that day only) and scoring every market. Lower Brier is better.
 *   npx tsx scripts/tune-ratings.ts [--days=45]
 */
const DAY = 86_400_000;
const days = Number((process.argv.find((a) => a.startsWith('--days=')) ?? '--days=45').split('=')[1]);

async function main() {
  const matches = await query<{ home_ext: number; away_ext: number; hg: number; ag: number; t: number }>(
    `SELECT home_ext, away_ext, hg, ag, unixepoch(played_at) * 1000 AS t FROM training_results
      WHERE played_at > ? AND played_at < ? ORDER BY played_at`, [ago(days * DAY_MS), iso()]);
  const cal = await getCalibration(true);
  console.log(`${matches.length} finished matches from the last ${days} days; rho ${cal.rho}`);
  console.log('half-life  prior   predicted   Brier(all markets)   logloss(1X2)');
  const grid: [number, number][] = [];
  for (const h of [140, 200, 300]) for (const p of [8, 12, 16, 24]) grid.push([h, p]);
  const results: { h: number; p: number; brier: number }[] = [];
  for (const [h, p] of grid) {
    const book = await RatingBook.load({ halfLifeDays: h, prior: p });
    let n = 0, b = 0, ll = 0;
    for (const m of matches) {
      const xg = book.xg(m.home_ext, m.away_ext, Math.floor(m.t / DAY) * DAY);
      if (!xg) continue;
      const conf = footballMarketConfidence(xg[0], xg[1], cal.rho);
      n++;
      for (const mk of MARKETS) {
        const won = evaluateMarket(mk, m.hg, m.ag);
        if (won !== null && mk in conf) b += (conf[mk as GoalMarket] / 100 - +won) ** 2; // first-half and corner markets are not in the goals model
      }
      const res = m.hg > m.ag ? 'home_win' : m.hg < m.ag ? 'away_win' : 'draw';
      ll += -Math.log(Math.max(0.01, conf[res] / 100));
    }
    const brier = b / (n * MARKETS.length);
    results.push({ h, p, brier });
    console.log(`${String(h).padStart(8)}  ${String(p).padStart(5)}   ${String(n).padStart(8)}   ${brier.toFixed(5).padStart(18)}   ${(ll / n).toFixed(4).padStart(12)}`);
  }
  const best = results.reduce((a, c) => (c.brier < a.brier ? c : a));
  console.log(`\nbest: half-life ${best.h} days, prior ${best.p} (Brier ${best.brier.toFixed(5)})`);
}
run(main);
