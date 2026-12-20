/**
 * Team attack / defence ratings fitted from finished matches (multiplicative Poisson model with a home edge, a
 * time-decay on old results and a pseudo-game prior so teams with few matches stay near average).
 *
 *   expected home goals = mu * hfa * att[home] * def[away]
 *   expected away goals = mu / hfa * att[away] * def[home]
 *
 * att > 1 scores more than average, def > 1 concedes more than average.
 */
/** `hth`/`hta` are the half-time goals, present only when the provider gave them (loaded for training, not for predictions). */
export interface Result { home: number; away: number; hg: number; ag: number; t: number; hth?: number; hta?: number }
export interface TeamRating { att: number; def: number; games: number }
export interface LeagueFit { mu: number; hfa: number; games: number; teams: Map<number, TeamRating> }

const DAY = 86_400_000;
export const MIN_LEAGUE_RESULTS = 30;
export const MIN_TEAM_GAMES = 5;

export function fitLeague(results: Result[], asOf: number, halfLifeDays = 200, prior = 3): LeagueFit | null {
  const rs = results.filter((r) => r.t < asOf);
  if (rs.length < MIN_LEAGUE_RESULTS) return null;
  const w = rs.map((r) => Math.pow(0.5, (asOf - r.t) / DAY / halfLifeDays));
  let W = 0, H = 0, A = 0;
  rs.forEach((r, i) => { W += w[i]; H += w[i] * r.hg; A += w[i] * r.ag; });
  const mu = (H + A) / (2 * W);
  if (!(mu > 0) || !(H > 0) || !(A > 0)) return null;
  const hfa = Math.min(1.5, Math.max(0.8, Math.sqrt(H / A)));

  const ids = [...new Set(rs.flatMap((r) => [r.home, r.away]))];
  const idx = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const games = new Array<number>(n).fill(0);
  for (const r of rs) { games[idx.get(r.home)!]++; games[idx.get(r.away)!]++; }
  let att = new Array<number>(n).fill(1);
  let def = new Array<number>(n).fill(1);
  const k = prior * mu;

  for (let iter = 0; iter < 30; iter++) {
    const gf = new Array<number>(n).fill(0), ga = new Array<number>(n).fill(0);
    const ef = new Array<number>(n).fill(0), ed = new Array<number>(n).fill(0);
    rs.forEach((r, i) => {
      const h = idx.get(r.home)!, a = idx.get(r.away)!, wi = w[i];
      gf[h] += wi * r.hg; ef[h] += wi * mu * hfa * def[a];
      gf[a] += wi * r.ag; ef[a] += wi * (mu / hfa) * def[h];
      ga[h] += wi * r.ag; ed[h] += wi * (mu / hfa) * att[a];
      ga[a] += wi * r.hg; ed[a] += wi * mu * hfa * att[h];
    });
    const nAtt = att.map((_, i) => (gf[i] + k) / (ef[i] + k));
    const nDef = def.map((_, i) => (ga[i] + k) / (ed[i] + k));
    // keep the scale identifiable: mean rating (weighted by games) is 1
    const tot = games.reduce((s, g) => s + g, 0);
    const mA = nAtt.reduce((s, v, i) => s + v * games[i], 0) / tot;
    const mD = nDef.reduce((s, v, i) => s + v * games[i], 0) / tot;
    att = nAtt.map((v) => v / mA);
    def = nDef.map((v) => v / mD);
  }
  const teams = new Map<number, TeamRating>();
  ids.forEach((id, i) => teams.set(id, { att: att[i], def: def[i], games: games[i] }));
  return { mu, hfa, games: rs.length, teams };
}

/** Expected goals for a fixture. Teams may come from different leagues (cups, internationals): league scales are averaged. */
export function expectedGoals(
  home: { r: TeamRating; mu: number; hfa: number },
  away: { r: TeamRating; mu: number; hfa: number },
  /** Corners use the same ratings but a far higher scale, so they bring their own limits. */
  bounds: [number, number] = [0.2, 4],
): [number, number] {
  const mu = (home.mu + away.mu) / 2;
  const hfa = (home.hfa + away.hfa) / 2;
  const clamp = (x: number) => Math.min(bounds[1], Math.max(bounds[0], x));
  return [clamp(mu * hfa * home.r.att * away.r.def), clamp((mu / hfa) * away.r.att * home.r.def)];
}
