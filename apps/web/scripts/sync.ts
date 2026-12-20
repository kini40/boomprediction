import { ago, batch, DAY, iso } from '../src/server/db';
import { run } from './run';
import { analysePending, emptySummary, fullSync, purgeSampleFootball, refreshInsights, refreshOdds, refreshStale, retrainModel, syncCurated } from '../src/server/services/footballSync';
import { syncTraining, trainCalibration } from '../src/server/services/modelTraining';
import { databaseBytes, pruneOldData } from '../src/server/services/maintenance';

/**
 * Pulls live football data from API-Football into the database.
 *   npm run sync -w @premierpredictz/web                  full refresh
 *   npm run sync -w @premierpredictz/web -- --purge-sample  also delete seeded sample football matches first
 *   npm run sync -w @premierpredictz/web -- --competitions=3,848  refresh only these curated competitions (provider ids)
 *   npm run sync -w @premierpredictz/web -- --train         download results history + re-run the backtest/calibration only
 *   npm run sync -w @premierpredictz/web -- --reanalyse     re-predict all upcoming matches with the current model
 *   npm run sync -w @premierpredictz/web -- --catch-up      fetch final scores for matches that should have finished and settle their tips
 *   npm run sync -w @premierpredictz/web -- --prune [--dry-run]   remove data past its retention window (also runs nightly)
 *   npm run sync -w @premierpredictz/web -- --retrain       learn from every finished result now and re-predict upcoming matches (also runs nightly)
 *   npm run sync -w @premierpredictz/web -- --insights      download form / recent games / head-to-head for every shown match
 *   npm run sync -w @premierpredictz/web -- --odds          refresh bookmaker odds for upcoming predicted matches only
 *
 * Add --remote to work on the database on Cloudflare instead of the local one.
 */
async function main() {
  if (process.argv.includes('--purge-sample')) {
    const r = await purgeSampleFootball();
    console.log(`Removed sample football data: ${r.matches} matches, ${r.teams} unused teams.`);
  }
  const only = process.argv.find((a) => a.startsWith('--competitions='));
  if (only) {
    const s = await syncCurated(only.split('=')[1].split(',').map(Number).filter(Boolean));
    console.log(JSON.stringify(s, null, 2));
    process.exitCode = s.errors.length ? 1 : 0;
    return;
  }
  if (process.argv.includes('--catch-up')) {
    const s = emptySummary();
    const n = await refreshStale(s, true);
    console.log(`Looked up ${n} unfinished matches: ${s.fixtures} updated, ${s.settled} tips settled.`);
    if (s.errors.length) console.log(s.errors.join('\n'));
    process.exitCode = s.errors.length ? 1 : 0;
    return;
  }
  if (process.argv.includes('--prune')) {
    const dry = process.argv.includes('--dry-run');
    const r = await pruneOldData(dry);
    console.log(`${dry ? 'Would remove' : 'Removed'} ${r.total} rows past their retention window:`);
    for (const x of r.rules) console.log(`  ${String(x.rows).padStart(7)}  ${x.name} (${x.table})`);
    console.log(`Database size: ${Math.round((await databaseBytes()) / 1048576)} MB`);
    return;
  }
  if (process.argv.includes('--retrain')) {
    const s = await retrainModel('manual');
    console.log(`Retrained: ${s.trainingResults} new results from ${s.trainedLeagues} competitions, ${s.analysed} upcoming matches predicted again.`);
    if (s.errors.length) console.log(s.errors.join('\n'));
    process.exitCode = s.errors.length ? 1 : 0;
    return;
  }
  if (process.argv.includes('--insights')) {
    const s = emptySummary();
    await refreshInsights(s);
    console.log(`Insights: ${s.insights} provider requests.`);
    if (s.errors.length) console.log(s.errors.join('\n'));
    process.exitCode = s.errors.length ? 1 : 0;
    return;
  }
  if (process.argv.includes('--odds')) {
    const s = emptySummary();
    await refreshOdds(s);
    console.log(`Odds stored for ${s.odds} matches.`);
    if (s.errors.length) console.log(s.errors.join('\n'));
    process.exitCode = s.errors.length ? 1 : 0;
    return;
  }
  if (process.argv.includes('--train')) {
    const errors: string[] = [];
    console.log('Downloaded training data:', JSON.stringify(await syncTraining(errors)));
    const report = await trainCalibration();
    console.log(`Backtest: ${report.matches} held-out matches across ${report.leagues} competitions`);
    if (report.dixonColes) {
      const d = report.dixonColes;
      console.log(`Dixon-Coles rho ${d.rho}: held-out log-lik/match ${d.llPlain.toFixed(4)} -> ${d.llCorrected.toFixed(4)}; draw prob ${(d.drawPlain*100).toFixed(1)}% -> ${(d.drawCorrected*100).toFixed(1)}% (actual ${(d.drawActual*100).toFixed(1)}%)`);
    }
    for (const m of report.markets) {
      console.log(`  ${m.market.padEnd(13)} base ${(m.baseRate * 100).toFixed(1)}%  brier ${m.brierRaw.toFixed(4)} -> ${m.brierCalibrated.toFixed(4)}`);
    }
    if (errors.length) console.log(errors.join('\n'));
    return;
  }
  if (process.argv.includes('--reanalyse')) {
    // Re-predict upcoming matches and recent after-the-fact (backtest) ones. Live predictions made before kickoff are kept.
    await batch([
      [`DELETE FROM match_predictions WHERE match_id IN (
          SELECT id FROM matches WHERE status IN ('live','ended') AND predicted_at > kickoff_at AND kickoff_at > ?)`, [ago(3 * DAY)]],
      [`UPDATE matches SET analysis_status = NULL, model_version = 0, tip_outcome = 'pending', updated_at = ?1
         WHERE ext_id IS NOT NULL AND (status = 'upcoming'
           OR (status IN ('live','ended') AND predicted_at > kickoff_at AND kickoff_at > ?2))`, [iso(), ago(3 * DAY)]],
    ]);
    const report = await trainCalibration();
    console.log(`Calibration refreshed on ${report.matches} held-out matches.`);
    if (report.dixonColes) {
      const d = report.dixonColes;
      console.log(`Dixon-Coles rho ${d.rho}: held-out log-lik/match ${d.llPlain.toFixed(4)} -> ${d.llCorrected.toFixed(4)}; draw prob ${(d.drawPlain*100).toFixed(1)}% -> ${(d.drawCorrected*100).toFixed(1)}% (actual ${(d.drawActual*100).toFixed(1)}%)`);
    }
    const sum = emptySummary();
    await analysePending(sum);
    console.log(JSON.stringify(sum, null, 2));
    return;
  }
  const s = await fullSync();
  console.log(JSON.stringify(s, null, 2));
  process.exitCode = s.errors.length ? 1 : 0;
}
run(main);
