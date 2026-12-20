/**
 * Checks src/server/lib/publishedLeagues.ts against the provider: prints each listed competition as the provider names it, so a
 * wrong id or a mislabelled entry is easy to spot, plus the provider's own data-coverage flags (statistics, line-ups,
 * injuries, odds, predictions). Costs one request.   Usage: npm run leagues:check -w @premierpredictz/web [-- <season>]
 */
import { CUPS_AND_INTERNATIONAL, DOMESTIC_LEAGUES } from '../src/server/lib/publishedLeagues';
import { fb, requestsRemaining } from '../src/server/lib/footballApi';
import { seasonFor } from '../src/server/services/footballSync';
import { run } from './run';

run(async () => {
const season = Number(process.argv[2]) || seasonFor();
const all = await fb<any>('/leagues', { season });
const byId = new Map<number, any>(all.map((l) => [l.league.id, l]));
console.log(`Provider lists ${all.length} competitions for season ${season}; ${requestsRemaining()} requests left today.\n`);

let problems = 0;
for (const [group, list] of [['domestic', DOMESTIC_LEAGUES], ['cups & international', CUPS_AND_INTERNATIONAL]] as const) {
  console.log(`== ${group}`);
  for (const [id, label] of list) {
    const l = byId.get(id);
    if (!l) { problems++; console.log(`  ?? ${id} ${label}: not offered by the provider for ${season}`); continue; }
    const cov = (l.seasons ?? []).find((s: any) => s.year === season)?.coverage;
    const f = cov?.fixtures ?? {};
    const flags = `stats:${f.statistics_fixtures ? 'y' : 'n'} lineups:${f.lineups ? 'y' : 'n'} inj:${cov?.injuries ? 'y' : 'n'} odds:${cov?.odds ? 'y' : 'n'} pred:${cov?.predictions ? 'y' : 'n'}`;
    const thin = !f.statistics_fixtures || !cov?.odds;
    if (thin) problems++;
    console.log(`  ${thin ? '!!' : 'ok'} ${String(id).padStart(4)} ${label.padEnd(44)} -> ${l.league.name} | ${l.country?.name} | ${l.league.type} | ${flags}`);
  }
}
console.log(`\n${problems} entries to look at (not offered, or no fixture statistics / no bookmaker odds).`);
});
