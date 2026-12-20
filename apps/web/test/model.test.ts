import { describe, expect, it } from 'vitest';
import { applyCurve, brier, fitIsotonic } from '../src/server/lib/calibration';
import { estimateRho, meanLogLik, tau, type GoalSample } from '../src/server/lib/dixonColes';
import { footballMarketConfidence } from '../src/server/lib/predictor';
import { expectedGoals, fitLeague, type Result } from '../src/server/lib/ratings';

const DAY = 86_400_000;

/** Deterministic season: team 1 is strong, team 4 is weak, everyone plays everyone home and away. */
function season(): Result[] {
  const strength: Record<number, [number, number]> = { 1: [1.8, 0.7], 2: [1.2, 1.1], 3: [1.0, 1.2], 4: [0.6, 1.9] }; // [attack, defence-leak]
  const rs: Result[] = [];
  let t = 0, seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const pois = (l: number) => { let k = 0, p = Math.exp(-l), s = p, u = rnd(); while (u > s && k < 12) { k++; p *= l / k; s += p; } return k; };
  for (let round = 0; round < 12; round++) {
    for (const h of [1, 2, 3, 4]) for (const a of [1, 2, 3, 4]) {
      if (h === a) continue;
      rs.push({ home: h, away: a, hg: pois(1.3 * 1.1 * strength[h][0] * strength[a][1] / 1.1), ag: pois(1.3 * strength[a][0] * strength[h][1] / 1.1), t: t += DAY });
    }
  }
  return rs;
}

describe('team ratings', () => {
  it('recovers who is strong and who is weak', () => {
    const rs = season();
    const fit = fitLeague(rs, rs[rs.length - 1].t + DAY)!;
    expect(fit).not.toBeNull();
    const t = fit.teams;
    expect(t.get(1)!.att).toBeGreaterThan(t.get(4)!.att);
    expect(t.get(4)!.def).toBeGreaterThan(t.get(1)!.def); // weak team concedes more
    const strongHome = expectedGoals({ r: t.get(1)!, mu: fit.mu, hfa: fit.hfa }, { r: t.get(4)!, mu: fit.mu, hfa: fit.hfa });
    const weakHome = expectedGoals({ r: t.get(4)!, mu: fit.mu, hfa: fit.hfa }, { r: t.get(1)!, mu: fit.mu, hfa: fit.hfa });
    expect(strongHome[0]).toBeGreaterThan(strongHome[1]);
    expect(weakHome[0]).toBeLessThan(weakHome[1]);
  });

  it('uses only results played before the cut-off (no look-ahead)', () => {
    const rs = season();
    const mid = rs[Math.floor(rs.length / 2)].t;
    const early = fitLeague(rs, mid)!;
    const late = fitLeague(rs, rs[rs.length - 1].t + DAY)!;
    expect(early.games).toBeLessThan(late.games);
    expect(fitLeague(rs, rs[5].t)).toBeNull(); // too little history before that point
  });

  it('keeps teams with very little data close to average', () => {
    const rs = season();
    rs.push({ home: 99, away: 1, hg: 6, ag: 0, t: rs[rs.length - 1].t + 1 }); // one freak result for a newcomer
    const fit = fitLeague(rs, rs[rs.length - 1].t + DAY)!;
    expect(fit.teams.get(99)!.att).toBeLessThan(2); // not blown up by one game
  });
});

describe('calibration', () => {
  it('is monotone and fixes an over-confident model', () => {
    // a model that says 90% but is right 70% of the time, and says 30% but is right 30%
    const ps: number[] = [], ys: number[] = [];
    for (let i = 0; i < 1000; i++) { ps.push(0.9); ys.push(i % 10 < 7 ? 1 : 0); ps.push(0.3); ys.push(i % 10 < 3 ? 1 : 0); }
    const curve = fitIsotonic(ps, ys);
    expect(applyCurve(curve, 0.9)).toBeCloseTo(0.7, 1);
    expect(applyCurve(curve, 0.3)).toBeCloseTo(0.3, 1);
    expect(applyCurve(curve, 0.6)).toBeGreaterThanOrEqual(applyCurve(curve, 0.3));
    expect(brier(ps.map((p) => applyCurve(curve, p)), ys)).toBeLessThan(brier(ps, ys));
  });

  it('passes probabilities through when there is no curve yet', () => {
    expect(applyCurve(undefined, 0.42)).toBe(0.42);
    expect(applyCurve([], 0.42)).toBe(0.42);
  });
});

describe('Dixon-Coles low-score correction', () => {
  it('leaves everything unchanged when rho is 0 and only touches the four low scorelines', () => {
    for (const [x, y] of [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 3]]) expect(tau(x, y, 1.4, 1.1, 0)).toBe(1);
    expect(tau(2, 1, 1.4, 1.1, -0.1)).toBe(1);
    expect(tau(0, 0, 1.4, 1.1, -0.1)).toBeGreaterThan(1); // 0-0 more likely
    expect(tau(1, 1, 1.4, 1.1, -0.1)).toBeGreaterThan(1); // 1-1 more likely
    expect(tau(1, 0, 1.4, 1.1, -0.1)).toBeLessThan(1);    // 1-0 less likely
    expect(tau(0, 1, 1.4, 1.1, -0.1)).toBeLessThan(1);
  });

  it('keeps scoreline probabilities summing to one', () => {
    let total = 0;
    const pois = (l: number, k: number) => Math.exp(-l) * l ** k / [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800][k];
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) total += pois(1.5, i) * pois(1.1, j) * tau(i, j, 1.5, 1.1, -0.12);
    expect(total).toBeCloseTo(1, 3);
  });

  it('raises draw probability and lowers narrow-win probability for a negative rho', () => {
    const plain = footballMarketConfidence(1.4, 1.1);
    const dc = footballMarketConfidence(1.4, 1.1, -0.12);
    expect(dc.draw).toBeGreaterThan(plain.draw);
    expect(dc.home_win + dc.away_win + dc.draw).toBeGreaterThanOrEqual(98);
    expect(dc.home_win + dc.away_win + dc.draw).toBeLessThanOrEqual(102);
  });

  it('recovers a known rho from simulated scorelines', () => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const trueRho = -0.15;
    const samples: GoalSample[] = [];
    for (let n = 0; n < 40000; n++) {
      const hx = 1.0 + rnd(), ax = 0.8 + rnd() * 0.8;
      // sample a scoreline from the corrected joint distribution by inversion
      let u = rnd(), hg = 0, ag = 0, done = false;
      const pois = (l: number, k: number) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };
      for (let i = 0; i <= 8 && !done; i++) for (let j = 0; j <= 8 && !done; j++) {
        u -= pois(hx, i) * pois(ax, j) * tau(i, j, hx, ax, trueRho);
        if (u <= 0) { hg = i; ag = j; done = true; }
      }
      samples.push({ hx, ax, hg, ag });
    }
    const est = estimateRho(samples);
    expect(est).toBeGreaterThan(-0.22);
    expect(est).toBeLessThan(-0.08);
    expect(meanLogLik(samples, est)).toBeGreaterThan(meanLogLik(samples, 0));
  });
});
