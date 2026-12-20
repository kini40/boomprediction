import { ago, batch, chunks, col, HOUR, iso, list, query, queryOne, queryRaw, type Statement } from '../db';
import { applyCurve, brier, fitIsotonic, type Curve } from '../lib/calibration';
import { estimateRho, meanLogLik, type GoalSample } from '../lib/dixonColes';
import { fb, requestsRemaining } from '../lib/footballApi';
import { MARKET_BASE_RATE } from '../lib/analysis';
import { CALIBRATION_REQUIRED, CORNER_MARKETS, HALF_CORNER_MARKETS, MARKETS, cornerLine, evaluateMarket, halfCornerLine, type Market } from '../lib/markets';
import {
  DEFAULT_CORNER_DISPERSION, DEFAULT_HT_CORNER_SHARE, DEFAULT_HT_SHARE, cornerConfidence, estimateCornerDispersion, footballMarketConfidence,
  halfCornerConfidence, type HalfTimeShare,
} from '../lib/predictor';
import { PUBLISHED_LEAGUE_IDS } from '../lib/publishedLeagues';
import { expectedGoals, fitLeague, MIN_TEAM_GAMES, type LeagueFit, type Result } from '../lib/ratings';

const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
const DAY = 86_400_000;

// ---------------------------------------------------------------- training data

/**
 * Downloads finished matches for every competition that has fixtures in the app: the current and previous season the
 * first time, then only what is new. Returns how many competitions were refreshed and how many results were stored.
 */
export async function syncTraining(errors: string[], maxLeagues = 400, minAgeHours = 20): Promise<{ leagues: number; results: number }> {
  const leagues = await query<{ id: number; ext_id: number; season: number; training_synced_at: string | null; training_ht_at: string | null }>(
    `SELECT l.id, l.ext_id, l.season, l.training_synced_at, l.training_ht_at FROM leagues l
      WHERE l.ext_id IS NOT NULL AND l.season IS NOT NULL AND l.sport = 'football'
        AND l.ext_id IN (SELECT value FROM json_each(?))
        AND EXISTS (SELECT 1 FROM matches m WHERE m.league_id = l.id AND m.kickoff_at > ?)
        AND (l.training_synced_at IS NULL OR l.training_synced_at < ? OR l.training_ht_at IS NULL)
      ORDER BY l.training_synced_at NULLS FIRST, l.id LIMIT ?`,
    [list(PUBLISHED_LEAGUE_IDS), ago(3 * DAY), ago(minAgeHours * HOUR), maxLeagues]);
  let stored = 0, done = 0;
  for (const l of leagues) {
    if ((requestsRemaining() ?? Infinity) < 400) { errors.push('Stopped training download: daily request budget low'); break; }
    const first = !l.training_synced_at;
    // A competition stored before half-time scores were kept is downloaded in full once more, to fill them in.
    const full = first || !l.training_ht_at;
    const seasons = full ? [l.season, l.season - 1] : [l.season];
    const from = full ? undefined : isoDay(Date.parse(l.training_synced_at!) - DAY);
    try {
      const rows: unknown[][] = [];
      for (const season of seasons) {
        const fixtures = await fb<any>('/fixtures', {
          league: l.ext_id, season, status: 'FT-AET-PEN', timezone: 'UTC', from, to: from ? isoDay(Date.now()) : undefined,
        });
        for (const f of fixtures) {
          const hg = f.score?.fulltime?.home ?? f.goals?.home, ag = f.score?.fulltime?.away ?? f.goals?.away;
          if (hg == null || ag == null || !f.teams?.home?.id || !f.teams?.away?.id) continue;
          rows.push([f.fixture.id, l.ext_id, season, iso(f.fixture.date), f.teams.home.id, f.teams.away.id, hg, ag,
            f.score?.halftime?.home ?? null, f.score?.halftime?.away ?? null]);
        }
      }
      const inserts: Statement[] = chunks(rows, 2000).map((part) => [
        `INSERT INTO training_results (fixture_ext, league_ext, season, played_at, home_ext, away_ext, hg, ag, ht_home, ht_away)
         SELECT ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(col).join(', ')} FROM json_each(?) WHERE true
         ON CONFLICT (fixture_ext) DO UPDATE SET ht_home = excluded.ht_home, ht_away = excluded.ht_away
           WHERE training_results.ht_home IS NULL AND excluded.ht_home IS NOT NULL
         RETURNING fixture_ext`, [list(part)]]);
      const done_: Statement[] = [[
        'UPDATE leagues SET training_synced_at = ?1, training_ht_at = COALESCE(training_ht_at, ?1) WHERE id = ?2', [iso(), l.id]]];
      // Matches that had no data before can be looked at again now.
      if (first) done_.push([
        `UPDATE matches SET analysis_status = NULL WHERE league_id = ? AND analysis_status = 'insufficient' AND status = 'upcoming'`, [l.id]]);
      const results = await batch([...inserts, ...done_]);
      stored += results.slice(0, inserts.length).reduce((n, r) => n + r.rows.length, 0);
      done++;
    } catch (e) {
      errors.push(`training league ${l.ext_id}: ${(e as Error).message}`);
    }
  }
  return { leagues: done, results: stored };
}

// ---------------------------------------------------------------- ratings

/** Rating settings in use (chosen by `scripts/tune-ratings.ts` on held-out matches). */
export const RATING_HALF_LIFE_DAYS = 200;
export const RATING_PRIOR = 8;

const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** How many of a team's latest games decide which competition it is rated in. */
const LEAGUE_LOOKBACK = 20;

/**
 * All stored results grouped by competition. A team is rated within the competition of its latest games *as of the
 * prediction date* (so a relegated or promoted team is judged against its new division, and a backtest never uses a move
 * that had not happened yet). Cup and European games are a minority of a team's latest games, so the league wins.
 */
export class RatingBook {
  private fits = new Map<string, LeagueFit | null>();
  private constructor(
    readonly byLeague: Map<number, Result[]>, private games: Map<number, { t: number; league: number }[]>,
    private halfLifeDays: number, private prior: number,
  ) {}

  /** `halfLifeDays` = how fast old results fade; `prior` = pseudo-games of average form mixed into every team. */
  /**
   * `corners: true` loads the corner counts in place of the goals (`hg`/`ag` then hold corners, `hth`/`hta` the first-half corners), for
   * matches that have them: the same ratings machinery rates how many corners each side wins and concedes.
   */
  static async load(opts: { halfLifeDays?: number; prior?: number; withHalfTime?: boolean; corners?: boolean } = {}): Promise<RatingBook> {
    // Well over 100,000 rows: read as arrays to keep the Worker's memory low. Half-time scores are only needed for training.
    const rows = await queryRaw<[number, number, number, number, number, number, number | null, number | null]>(
      opts.corners
        ? `SELECT league_ext, home_ext, away_ext, ch, ca, unixepoch(played_at) * 1000 AS t, ch1, ca1
             FROM training_results WHERE ch IS NOT NULL AND ca IS NOT NULL ORDER BY league_ext, played_at`
        : `SELECT league_ext, home_ext, away_ext, hg, ag, unixepoch(played_at) * 1000 AS t${opts.withHalfTime ? ', ht_home, ht_away' : ''}
             FROM training_results ORDER BY league_ext, played_at`);
    const byLeague = new Map<number, Result[]>();
    const games = new Map<number, { t: number; league: number }[]>();
    for (const [league, home, away, hg, ag, t, hth, hta] of rows) {
      const result: Result = { home, away, hg, ag, t };
      if (hth != null && hta != null) { result.hth = hth; result.hta = hta; }
      (byLeague.get(league) ?? byLeague.set(league, []).get(league)!).push(result);
      for (const team of [home, away]) (games.get(team) ?? games.set(team, []).get(team)!).push({ t, league });
    }
    for (const g of games.values()) g.sort((a, b) => a.t - b.t);
    return new RatingBook(byLeague, games, opts.halfLifeDays ?? RATING_HALF_LIFE_DAYS, opts.prior ?? RATING_PRIOR);
  }

  get size() { return this.byLeague.size; }

  /** The competition a team is rated in on `asOf`: the most common one among its last 20 games before that moment. */
  leagueOf(team: number, asOf: number): number | null {
    const g = this.games.get(team);
    if (!g?.length) return null;
    let lo = 0, hi = g.length; // first index with t >= asOf
    while (lo < hi) { const mid = (lo + hi) >> 1; if (g[mid].t < asOf) lo = mid + 1; else hi = mid; }
    const recent = g.slice(Math.max(0, lo - LEAGUE_LOOKBACK), lo);
    if (!recent.length) return null;
    const count = new Map<number, number>();
    for (const x of recent) count.set(x.league, (count.get(x.league) ?? 0) + 1);
    let best = recent[recent.length - 1].league; // tie: the most recent game's competition
    for (const [lg, n] of count) if (n > count.get(best)!) best = lg;
    return best;
  }

  private fit(league: number, asOf: number): LeagueFit | null {
    const key = `${league}:${Math.floor(asOf / 3_600_000)}`;
    if (!this.fits.has(key)) this.fits.set(key, fitLeague(this.byLeague.get(league) ?? [], asOf, this.halfLifeDays, this.prior));
    return this.fits.get(key)!;
  }

  private team(ext: number, asOf: number) {
    const lg = this.leagueOf(ext, asOf);
    if (lg == null) return null;
    const fit = this.fit(lg, asOf);
    const r = fit?.teams.get(ext);
    return fit && r && r.games >= MIN_TEAM_GAMES ? { r, mu: fit.mu, hfa: fit.hfa } : null;
  }

  /** Expected goals using only results played before `asOf`, or null when either side has too little history. */
  xg(homeExt: number, awayExt: number, asOf: number): [number, number] | null {
    return this.predict(homeExt, awayExt, asOf)?.xg ?? null;
  }

  /** Expected goals together with the ratings they came from. */
  predict(homeExt: number, awayExt: number, asOf: number, bounds?: [number, number]) {
    const h = this.team(homeExt, asOf), a = this.team(awayExt, asOf);
    if (!h || !a) return null;
    const side = (t: NonNullable<typeof h>) => ({ att: round3(t.r.att), def: round3(t.r.def), games: t.r.games });
    return {
      xg: expectedGoals(h, a, bounds),
      inputs: { mu: round3((h.mu + a.mu) / 2), hfa: round3((h.hfa + a.hfa) / 2), home: side(h), away: side(a) },
    };
  }
}

// ---------------------------------------------------------------- calibration

export interface Calibration {
  curves: Partial<Record<Market, Curve>>; base: Record<Market, number>; trainedAt: string | null;
  /** Dixon-Coles low-score dependence (0 before the first training run). */
  rho: number;
  /** Share of each side's goals that come before half time (a default before the first training run with half-time scores). */
  htShare: HalfTimeShare;
  /** How widely corner totals spread around their expected value (see `negativeBinomialAtLeast`). */
  cornerDisp: number;
  /** Share of each side's corners won in the first half, and the spread of the first-half total. */
  htCornerShare: HalfTimeShare;
  htCornerDisp: number;
}
let cached: { at: number; value: Calibration } | null = null;

/** The learned per-market calibration (cached for 10 minutes); falls back to rough constants before first training. */
export async function getCalibration(force = false): Promise<Calibration> {
  if (!force && cached && Date.now() - cached.at < 600_000) return cached.value;
  const rows = await query<{ market: Market; curve: string; base_rate: number; trained_at: string }>(
    'SELECT market, curve, base_rate, trained_at FROM model_calibration');
  const base = { ...MARKET_BASE_RATE };
  const curves: Partial<Record<Market, Curve>> = {};
  for (const r of rows) { curves[r.market] = JSON.parse(r.curve) as Curve; base[r.market] = Math.round(r.base_rate * 1000) / 10; }
  const dc = await queryOne<{ value: string }>(`SELECT value FROM model_params WHERE key = 'dc_rho'`);
  const shares = await query<{ key: string; value: string }>(`SELECT key, value FROM model_params WHERE key IN ('ht_share_home', 'ht_share_away', 'corner_disp', 'ht_corner_share_home', 'ht_corner_share_away', 'ht_corner_disp')`);
  const share = (key: string, fallback: number) => { const v = Number(shares.find((s) => s.key === key)?.value); return Number.isFinite(v) && v > 0 ? v : fallback; };
  const value = {
    curves, base, trainedAt: rows[0]?.trained_at ?? null, rho: dc ? Number(dc.value) : 0,
    htShare: { home: share('ht_share_home', DEFAULT_HT_SHARE.home), away: share('ht_share_away', DEFAULT_HT_SHARE.away) },
    cornerDisp: share('corner_disp', DEFAULT_CORNER_DISPERSION),
    htCornerShare: { home: share('ht_corner_share_home', DEFAULT_HT_CORNER_SHARE.home), away: share('ht_corner_share_away', DEFAULT_HT_CORNER_SHARE.away) },
    htCornerDisp: share('ht_corner_disp', DEFAULT_CORNER_DISPERSION),
  };
  cached = { at: Date.now(), value };
  return value;
}

/** Raw model percentages -> calibrated percentages (1-99). */
export function calibrate(raw: Partial<Record<Market, number>>, cal: Calibration): Partial<Record<Market, number>> {
  const out: Partial<Record<Market, number>> = {};
  for (const m of MARKETS) {
    const p = raw[m];
    if (p != null) out[m] = Math.min(99, Math.max(1, Math.round(100 * applyCurve(cal.curves[m], p / 100))));
  }
  return out;
}

/** The market percentages to store: a market added after launch is left out until its calibration has been learned from results. */
export function publishable(conf: Partial<Record<Market, number>>, cal: Calibration): Partial<Record<Market, number>> {
  const out: Partial<Record<Market, number>> = { ...conf };
  for (const m of CALIBRATION_REQUIRED) if (!cal.curves[m]) delete out[m];
  return out;
}

/** A market needs at least this many held-out predictions before its calibration is trusted. */
const MIN_MARKET_SAMPLES = 500;
/** Corners are counted in the high single digits a side, so the expected values need room the goal limits do not give. */
export const CORNER_BOUNDS: [number, number] = [1, 12];

export interface TrainReport {
  leagues: number; matches: number;
  /** Dixon-Coles: fitted rho and its held-out effect (log-likelihood per match, mean draw probability vs actual draw rate). */
  dixonColes?: { rho: number; llPlain: number; llCorrected: number; drawPlain: number; drawCorrected: number; drawActual: number };
  markets: { market: Market; samples: number; baseRate: number; brierRaw: number; brierCalibrated: number }[];
}

/**
 * Honest backtest: for each competition with enough history, ratings are fitted on the first 70% of its matches and
 * used to predict the last 30%. Predictions vs what actually happened give a per-market calibration curve, and the
 * base rate of every market. Brier scores are measured cross-fitted (curve learned on half the competitions, scored
 * on the other half) so the reported improvement is not flattered.
 */
export async function trainCalibration(): Promise<TrainReport> {
  const book = await RatingBook.load({ withHalfTime: true });
  const byLeague = book.byLeague;
  const allCount = Object.fromEntries(MARKETS.map((m) => [m, { hit: 0, n: 0 }])) as Record<Market, { hit: number; n: number }>;

  // 1. Held-out predictions: ratings from the first 70% of each competition, expected goals for the last 30%.
  type Held = GoalSample & { fold: number; hth?: number; hta?: number };
  const held: Held[] = [];
  const half = { rows: 0, home: 0, away: 0, fullHome: 0, fullAway: 0 };
  let li = 0, used = 0;
  for (const results of byLeague.values()) {
    for (const r of results) {
      const ht = r.hth != null ? { home: r.hth, away: r.hta } : null;
      for (const m of MARKETS) {
        const won = evaluateMarket(m, r.hg, r.ag, ht);
        if (won === null) continue; // a half-time market of a result that has no half-time score
        allCount[m].n++;
        if (won) allCount[m].hit++;
      }
      if (ht) { half.rows++; half.home += r.hth!; half.away += r.hta!; half.fullHome += r.hg; half.fullAway += r.ag; }
    }
    if (results.length < 150) continue;
    const cut = Math.floor(results.length * 0.7);
    const fit = fitLeague(results.slice(0, cut), results[cut].t, RATING_HALF_LIFE_DAYS, RATING_PRIOR);
    if (!fit) continue;
    used++;
    for (const r of results.slice(cut)) {
      const h = fit.teams.get(r.home), a = fit.teams.get(r.away);
      if (!h || !a || h.games < MIN_TEAM_GAMES || a.games < MIN_TEAM_GAMES) continue;
      const [hx, ax] = expectedGoals({ r: h, mu: fit.mu, hfa: fit.hfa }, { r: a, mu: fit.mu, hfa: fit.hfa });
      held.push({ hx, ax, hg: r.hg, ag: r.ag, hth: r.hth, hta: r.hta, fold: li % 2 });
    }
    li++;
  }
  const report: TrainReport = { leagues: used, matches: held.length, markets: [] };
  if (held.length < 500) return report; // not enough evidence to calibrate anything yet

  // 2. Dixon-Coles rho. Reported honestly: fitted on one half of the competitions, scored on the other half.
  const fold = (f: number) => held.filter((x) => x.fold === f);
  const rho = estimateRho(held);
  const rhoA = estimateRho(fold(0)), rhoB = estimateRho(fold(1));
  const llPlain = (meanLogLik(fold(1), 0) * fold(1).length + meanLogLik(fold(0), 0) * fold(0).length) / held.length;
  const llCorrected = (meanLogLik(fold(1), rhoA) * fold(1).length + meanLogLik(fold(0), rhoB) * fold(0).length) / held.length;
  const drawProb = (r: number) => held.reduce((t, x) => t + footballMarketConfidence(x.hx, x.ax, r).draw, 0) / held.length / 100;
  report.dixonColes = {
    rho, llPlain, llCorrected, drawPlain: drawProb(0), drawCorrected: drawProb(rho),
    drawActual: held.filter((x) => x.hg === x.ag).length / held.length,
  };
  const trainedAt = iso();
  const writes: Statement[] = [[
    `INSERT INTO model_params (key, value, detail, trained_at) VALUES ('dc_rho', ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, detail = excluded.detail, trained_at = excluded.trained_at`,
    [rho, JSON.stringify({ llPlain, llCorrected, folds: [rhoA, rhoB], matches: held.length }), trainedAt]]];

  // The share of goals scored before half time, from every result that has a half-time score (the default until there are enough).
  const shareOf = (ht: number, full: number, fallback: number) => (half.rows >= 2000 && full > 0 ? Math.min(0.6, Math.max(0.3, ht / full)) : fallback);
  const htShare: HalfTimeShare = {
    home: shareOf(half.home, half.fullHome, DEFAULT_HT_SHARE.home), away: shareOf(half.away, half.fullAway, DEFAULT_HT_SHARE.away),
  };
  for (const [key, value] of [['ht_share_home', htShare.home], ['ht_share_away', htShare.away]] as const) {
    writes.push([
      `INSERT INTO model_params (key, value, detail, trained_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, detail = excluded.detail, trained_at = excluded.trained_at`,
      [key, Math.round(value * 10000) / 10000, JSON.stringify({ resultsWithHalfTime: half.rows }), trainedAt]]);
  }

  // 3. Per-market calibration of the corrected probabilities. Brier scores are cross-fitted (curve learned on half the
  //    competitions, scored on the other half) so the reported improvement is not flattered.
  const samples = Object.fromEntries(MARKETS.map((m) => [m, { p: [] as number[], y: [] as number[], fold: [] as number[] }])) as
    Record<Market, { p: number[]; y: number[]; fold: number[] }>;
  for (const x of held) {
    const conf: Partial<Record<Market, number>> = footballMarketConfidence(x.hx, x.ax, rho, htShare);
    const ht = x.hth != null ? { home: x.hth, away: x.hta } : null;
    for (const m of MARKETS) {
      const won = evaluateMarket(m, x.hg, x.ag, ht);
      if (won === null) continue; // no half-time score for this match (or a corners market): it cannot teach this market
      samples[m].p.push(conf[m]! / 100);
      samples[m].y.push(won ? 1 : 0);
      samples[m].fold.push(x.fold);
    }
  }
  // Corners: their own ratings (corners won and conceded), tested the same way on the last 30% of each competition.
  const cornerBook = await RatingBook.load({ corners: true });
  const cornersHeld: { hx: number; ax: number; total: number; fold: number; first?: number }[] = [];
  const firstHalf = { rows: 0, home: 0, away: 0, fullHome: 0, fullAway: 0 };
  let ci = 0;
  for (const results of cornerBook.byLeague.values()) {
    for (const r of results) {
      for (const m of CORNER_MARKETS) { allCount[m].n++; if (r.hg + r.ag > cornerLine(m)!) allCount[m].hit++; }
      if (r.hth != null && r.hta != null) {
        for (const m of HALF_CORNER_MARKETS) { allCount[m].n++; if (r.hth + r.hta > halfCornerLine(m)!) allCount[m].hit++; }
        firstHalf.rows++; firstHalf.home += r.hth; firstHalf.away += r.hta; firstHalf.fullHome += r.hg; firstHalf.fullAway += r.ag;
      }
    }
    if (results.length < 150) continue;
    const cut = Math.floor(results.length * 0.7);
    const fit = fitLeague(results.slice(0, cut), results[cut].t, RATING_HALF_LIFE_DAYS, RATING_PRIOR);
    if (!fit) continue;
    for (const r of results.slice(cut)) {
      const h = fit.teams.get(r.home), a = fit.teams.get(r.away);
      if (!h || !a || h.games < MIN_TEAM_GAMES || a.games < MIN_TEAM_GAMES) continue;
      const [hx, ax] = expectedGoals({ r: h, mu: fit.mu, hfa: fit.hfa }, { r: a, mu: fit.mu, hfa: fit.hfa }, CORNER_BOUNDS);
      cornersHeld.push({ hx, ax, total: r.hg + r.ag, fold: ci % 2, first: r.hth != null && r.hta != null ? r.hth + r.hta : undefined });
    }
    ci++;
  }
  if (cornersHeld.length >= MIN_MARKET_SAMPLES) {
    const cornerDisp = estimateCornerDispersion(cornersHeld.map((x) => ({ mean: x.hx + x.ax, total: x.total })));
    writes.push([
      `INSERT INTO model_params (key, value, detail, trained_at) VALUES ('corner_disp', ?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, detail = excluded.detail, trained_at = excluded.trained_at`,
      [Math.round(cornerDisp * 100) / 100, JSON.stringify({ matches: cornersHeld.length }), trainedAt]]);
    for (const x of cornersHeld) {
      const conf = cornerConfidence(x.hx, x.ax, cornerDisp);
      for (const m of CORNER_MARKETS) {
        samples[m].p.push(conf[m] / 100);
        samples[m].y.push(x.total > cornerLine(m)! ? 1 : 0);
        samples[m].fold.push(x.fold);
      }
    }

    // First-half corners: the share each side wins before the break and the spread of that total, from every result with a first-half
    // figure; then the three lines, tested on the held-out matches that have one.
    const shareOf = (part: number, whole: number, fallback: number) =>
      (firstHalf.rows >= 300 && whole > 0 ? Math.min(0.65, Math.max(0.3, part / whole)) : fallback);
    const htCornerShare: HalfTimeShare = {
      home: shareOf(firstHalf.home, firstHalf.fullHome, DEFAULT_HT_CORNER_SHARE.home),
      away: shareOf(firstHalf.away, firstHalf.fullAway, DEFAULT_HT_CORNER_SHARE.away),
    };
    const withFirst = cornersHeld.filter((x) => x.first != null);
    if (withFirst.length >= MIN_MARKET_SAMPLES) {
      const htDisp = estimateCornerDispersion(withFirst.map((x) => ({ mean: x.hx * htCornerShare.home + x.ax * htCornerShare.away, total: x.first! })));
      for (const [key, value] of [['ht_corner_share_home', htCornerShare.home], ['ht_corner_share_away', htCornerShare.away], ['ht_corner_disp', htDisp]] as const) {
        writes.push([
          `INSERT INTO model_params (key, value, detail, trained_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (key) DO UPDATE SET value = excluded.value, detail = excluded.detail, trained_at = excluded.trained_at`,
          [key, Math.round(value * 10000) / 10000, JSON.stringify({ resultsWithFirstHalf: firstHalf.rows }), trainedAt]]);
      }
      for (const x of withFirst) {
        const conf = halfCornerConfidence(x.hx, x.ax, htCornerShare, htDisp);
        for (const m of HALF_CORNER_MARKETS) {
          samples[m].p.push(conf[m] / 100);
          samples[m].y.push(x.first! > halfCornerLine(m)! ? 1 : 0);
          samples[m].fold.push(x.fold);
        }
      }
    }
  }
  for (const m of MARKETS) {
    const s = samples[m];
    if (s.p.length < MIN_MARKET_SAMPLES) continue; // too little evidence: the market stays uncalibrated, and so unpublished
    const pick = (fold: number) => ({ p: s.p.filter((_, i) => s.fold[i] === fold), y: s.y.filter((_, i) => s.fold[i] === fold) });
    const a = pick(0), b = pick(1);
    const cal = (curve: Curve, t: { p: number[]; y: number[] }) => t.p.map((p) => applyCurve(curve, p));
    const crossRaw = brier([...a.p, ...b.p], [...a.y, ...b.y]);
    const crossCal = brier(
      [...cal(fitIsotonic(a.p, a.y), b), ...cal(fitIsotonic(b.p, b.y), a)], [...b.y, ...a.y]);
    const curve = fitIsotonic(s.p, s.y);
    const baseRate = allCount[m].hit / allCount[m].n;
    writes.push([
      `INSERT INTO model_calibration (market, curve, base_rate, samples, brier_raw, brier_cal, trained_at)
       VALUES (?,?,?,?,?,?,?)
       ON CONFLICT (market) DO UPDATE SET curve = excluded.curve, base_rate = excluded.base_rate, samples = excluded.samples,
         brier_raw = excluded.brier_raw, brier_cal = excluded.brier_cal, trained_at = excluded.trained_at`,
      [m, JSON.stringify(curve), baseRate, s.p.length, crossRaw, crossCal, trainedAt]]);
    report.markets.push({ market: m, samples: s.p.length, baseRate, brierRaw: crossRaw, brierCalibrated: crossCal });
  }
  await batch(writes);
  cached = null;
  return report;
}

/** Retrains when there is no calibration yet or the last one is older than a week. */
export async function trainCalibrationIfStale(): Promise<TrainReport | null> {
  const cal = await getCalibration(true);
  if (cal.trainedAt && Date.now() - Date.parse(cal.trainedAt) < 7 * DAY) return null;
  return trainCalibration();
}
