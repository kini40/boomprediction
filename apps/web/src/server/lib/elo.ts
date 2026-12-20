/**
 * Elo ratings built from results in date order. Unlike the per-competition Poisson ratings, an Elo rating follows a team
 * across competitions (league, cup, Europe), so it can compare sides that never share a league table.
 */
export interface EloResult { t: number; home: number; away: number; hg: number; ag: number }

export const ELO_START = 1500;
export const ELO_K = 20;
/** Rating points the home side is worth before kick-off (the standard football-Elo value). */
export const ELO_HOME = 65;
const MIN_GAMES = 5;

/** Expected score (win = 1, draw = 0.5) of the home side. */
export const eloExpected = (diff: number) => 1 / (1 + Math.pow(10, -diff / 400));

/** Bigger wins move ratings more (World Football Elo convention). */
const goalFactor = (gd: number) => (gd <= 1 ? 1 : gd === 2 ? 1.5 : (11 + gd) / 8);

export class EloBook {
  private hist = new Map<number, { t: number[]; r: number[] }>();

  /** `results` must be sorted by time, oldest first. */
  static build(results: EloResult[], k = ELO_K, home = ELO_HOME): EloBook {
    const book = new EloBook();
    const cur = new Map<number, number>();
    const push = (team: number, t: number, r: number) => {
      const h = book.hist.get(team) ?? book.hist.set(team, { t: [], r: [] }).get(team)!;
      h.t.push(t); h.r.push(r);
    };
    for (const m of results) {
      const rh = cur.get(m.home) ?? ELO_START, ra = cur.get(m.away) ?? ELO_START;
      const e = eloExpected(rh - ra + home);
      const s = m.hg > m.ag ? 1 : m.hg === m.ag ? 0.5 : 0;
      const delta = k * goalFactor(Math.abs(m.hg - m.ag)) * (s - e);
      cur.set(m.home, rh + delta); cur.set(m.away, ra - delta);
      push(m.home, m.t, rh + delta); push(m.away, m.t, ra - delta);
    }
    return book;
  }

  /** The team's rating from results played before `asOf`, or null with fewer than 5 games behind it. */
  rating(team: number, asOf: number): number | null {
    const h = this.hist.get(team);
    if (!h) return null;
    let lo = 0, hi = h.t.length; // number of games with t < asOf
    while (lo < hi) { const mid = (lo + hi) >> 1; if (h.t[mid] < asOf) lo = mid + 1; else hi = mid; }
    return lo >= MIN_GAMES ? h.r[lo - 1] : null;
  }

  /** Home rating minus away rating, home advantage included; null when either side is unrated. */
  diff(home: number, away: number, asOf: number, homeAdv = ELO_HOME): number | null {
    const a = this.rating(home, asOf), b = this.rating(away, asOf);
    return a == null || b == null ? null : a - b + homeAdv;
  }
}

/**
 * Splits an expected total of goals between the sides according to an Elo difference: `scale` controls how strongly a
 * rating gap pulls the split away from even. The total is unchanged.
 */
export function splitGoals(total: number, eloDiff: number, scale: number): [number, number] {
  const share = 1 / (1 + Math.exp(-2 * scale * eloDiff));
  return [total * share, total * (1 - share)];
}
