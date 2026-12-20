import fs from 'node:fs';
import path from 'node:path';
import { list, query } from '../src/server/db';
import { run } from './run';
import { chooseTip } from '../src/server/lib/analysis';
import { footballApiEnabled, requestsRemaining } from '../src/server/lib/footballApi';
import { MARKETS, evaluateMarket, type Market } from '../src/server/lib/markets';
import { compareToMarket, type MatchOdds } from '../src/server/lib/odds';
import { footballMarketConfidence } from '../src/server/lib/predictor';
import { config } from '../src/server/env';
import { calibrate, getCalibration, RatingBook } from '../src/server/services/modelTraining';
import { fetchOdds } from '../src/server/services/odds';

/**
 * Scores the model against the bookmakers on matches that have finished. For every finished match whose odds the provider
 * still holds (about the last 7 days) the model is run exactly as it would have been before that day (ratings from earlier
 * results only), then both are judged on what happened.
 *
 *   npm run odds:compare -w @premierpredictz/web                 last 7 days (downloads odds, ~4 requests per 10 matches)
 *   npm run odds:compare -w @premierpredictz/web -- --days=3     fewer days
 *
 * Downloaded odds are cached in apps/web/.data/odds-history.json so a re-run costs nothing.
 * Caveat: the calibration curves were fitted on a held-out slice that overlaps these days, so the model side is very slightly flattered.
 */
const DAY = 86_400_000;
const days = Number((process.argv.find((a) => a.startsWith('--days=')) ?? '--days=7').split('=')[1]);
const cachePath = path.resolve('.data', 'odds-history.json');
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

async function loadOdds(): Promise<Map<number, MatchOdds>> {
  const cache: Record<string, Record<string, MatchOdds>> = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, 'utf8')) : {};
  const out = new Map<number, MatchOdds>();
  for (let d = days; d >= 1; d--) {
    const date = isoDay(Date.now() - d * DAY);
    if (!cache[date]) {
      if (!footballApiEnabled()) { console.log(`no cached odds for ${date} and no API key`); continue; }
      console.log(`downloading odds for ${date} ...`);
      cache[date] = Object.fromEntries(await fetchOdds({ date }));
      fs.mkdirSync(path.dirname(cachePath), { recursive: true });
      fs.writeFileSync(cachePath, JSON.stringify(cache));
      console.log(`  ${Object.keys(cache[date]).length} matches priced; ${requestsRemaining() ?? '?'} requests left today`);
    }
    for (const [fx, o] of Object.entries(cache[date])) out.set(Number(fx), o);
  }
  return out;
}

interface Row { market: Market; model: number; market_p: number; best: number; won: boolean }

const clamp = (p: number) => Math.min(0.995, Math.max(0.005, p));
const logloss = (p: number, won: boolean) => -Math.log(clamp(won ? p : 1 - p));
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
const f = (x: number, d = 4) => (Number.isFinite(x) ? x.toFixed(d) : '   -  ');

async function main() {
  const odds = await loadOdds();
  const results = await query<{ fixture_ext: number; home_ext: number; away_ext: number; hg: number; ag: number; played_at: string }>(
    `SELECT fixture_ext, home_ext, away_ext, hg, ag, played_at FROM training_results WHERE fixture_ext IN (SELECT value FROM json_each(?))`, [list([...odds.keys()])]);
  const book = await RatingBook.load();
  const cal = await getCalibration(true);

  const rows: Row[] = [];
  const tipRows: (Row & { tipScore: number })[] = [];
  let noModel = 0;
  for (const r of results) {
    const q = odds.get(r.fixture_ext)!;
    const asOf = Math.floor(new Date(r.played_at).getTime() / DAY) * DAY;
    const xg = book.xg(r.home_ext, r.away_ext, asOf);
    if (!xg) { noModel++; continue; }
    const conf = calibrate(footballMarketConfidence(xg[0], xg[1], cal.rho), cal);
    const one = (m: Market): Row | null => {
      const quote = q[m];
      const won = evaluateMarket(m, r.hg, r.ag);
      const p = conf[m];
      return quote && won !== null && p != null ? { market: m, model: p / 100, market_p: quote.implied / 100, best: quote.best, won } : null;
    };
    for (const m of MARKETS) { const x = one(m); if (x) rows.push(x); }
    const tip = chooseTip(conf, cal.base, config.MIN_TIP_CONFIDENCE);
    const t = tip && one(tip.market);
    if (t) tipRows.push({ ...t, tipScore: tip.score });
  }

  console.log(`\n${results.length} finished matches with odds, ${noModel} skipped (no ratings), ${rows.length} market-level comparisons\n`);
  console.log('Accuracy of the probabilities (lower is better). "model" is the calibrated Premier Predictz probability, "market" the bookmaker consensus without margin.');
  console.log('market         n   hit%  model%  market%   Brier model  Brier market   logloss model  logloss market');
  const line = (name: string, rs: Row[]) => {
    console.log(`${name.padEnd(13)} ${String(rs.length).padStart(4)}  ${f(mean(rs.map((r) => +r.won)) * 100, 1).padStart(5)}  ${f(mean(rs.map((r) => r.model)) * 100, 1).padStart(6)}  ${f(mean(rs.map((r) => r.market_p)) * 100, 1).padStart(7)}` +
      `   ${f(mean(rs.map((r) => (r.model - +r.won) ** 2))).padStart(11)}  ${f(mean(rs.map((r) => (r.market_p - +r.won) ** 2))).padStart(12)}` +
      `   ${f(mean(rs.map((r) => logloss(r.model, r.won)))).padStart(13)}  ${f(mean(rs.map((r) => logloss(r.market_p, r.won)))).padStart(14)}`);
  };
  for (const m of MARKETS) line(m, rows.filter((r) => r.market === m));
  line('ALL', rows);

  // What if the published probability were a mix of the model and the bookmakers? weight = share given to the model.
  console.log('\nBlend: probability = w x model + (1 - w) x bookmakers (lower is better)');
  console.log('w model     Brier    logloss');
  for (const w of [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1]) {
    const bl = (r: Row) => w * r.model + (1 - w) * r.market_p;
    console.log(`${w.toFixed(1).padStart(7)}   ${f(mean(rows.map((r) => (bl(r) - +r.won) ** 2)))}   ${f(mean(rows.map((r) => logloss(bl(r), r.won))))}`);
  }

  // Does disagreeing with the market pay? Bucket every market by model minus market probability.
  console.log('\nWhen the model disagrees with the market (edge = model% - market%). ROI = profit per unit staked at the best price on offer.');
  console.log('edge bucket        n   model%  market%  actual%   ROI at best price');
  const buckets: [string, (e: number) => boolean][] = [
    ['< -10', (e) => e < -10], ['-10 to -5', (e) => e >= -10 && e < -5], ['-5 to 0', (e) => e >= -5 && e < 0],
    ['0 to 5', (e) => e >= 0 && e < 5], ['5 to 10', (e) => e >= 5 && e < 10], ['>= 10', (e) => e >= 10],
  ];
  const edgeOf = (r: Row) => (r.model - r.market_p) * 100;
  for (const [name, test] of buckets) {
    const rs = rows.filter((r) => test(edgeOf(r)));
    const roi = mean(rs.map((r) => (r.won ? r.best - 1 : -1)));
    console.log(`${name.padEnd(14)} ${String(rs.length).padStart(6)}  ${f(mean(rs.map((r) => r.model)) * 100, 1).padStart(7)}  ${f(mean(rs.map((r) => r.market_p)) * 100, 1).padStart(7)}  ${f(mean(rs.map((r) => +r.won)) * 100, 1).padStart(7)}   ${(f(roi * 100, 1) + '%').padStart(8)}`);
  }

  // The tips Premier Predictz would have published.
  const val = (r: Row) => compareToMarket(r.model * 100, { best: r.best, implied: r.market_p * 100 });
  console.log(`\nPublished tips (${tipRows.length}): hit rate ${f(mean(tipRows.map((r) => +r.won)) * 100, 1)}%, model said ${f(mean(tipRows.map((r) => r.model)) * 100, 1)}%, market said ${f(mean(tipRows.map((r) => r.market_p)) * 100, 1)}%`);
  console.log(`  average best price ${f(mean(tipRows.map((r) => r.best)), 2)}; ROI flat-staking every tip at the best price: ${f(mean(tipRows.map((r) => (r.won ? r.best - 1 : -1))) * 100, 1)}%`);
  const pos = tipRows.filter((r) => val(r).value > 0);
  console.log(`  tips the model rates as value (model% x price > 1): ${pos.length} of ${tipRows.length}; hit ${f(mean(pos.map((r) => +r.won)) * 100, 1)}%, ROI ${f(mean(pos.map((r) => (r.won ? r.best - 1 : -1))) * 100, 1)}%`);
  const neg = tipRows.filter((r) => val(r).value <= 0);
  console.log(`  tips priced below the model's fair price: ${neg.length}; hit ${f(mean(neg.map((r) => +r.won)) * 100, 1)}%, ROI ${f(mean(neg.map((r) => (r.won ? r.best - 1 : -1))) * 100, 1)}%`);
}
run(main);
