/**
 * Dixon-Coles (1997) low-score correction. Independent Poisson goals under-predict 0-0 and 1-1 and over-predict 1-0 and
 * 0-1; tau nudges those four scorelines by a dependence parameter rho (usually slightly negative) and leaves every
 * other scoreline alone. The four adjustments cancel exactly, so the probabilities still sum to one.
 */
export function tau(x: number, y: number, lambda: number, mu: number, rho: number): number {
  if (rho === 0 || x > 1 || y > 1) return 1;
  const t = x === 0 && y === 0 ? 1 - lambda * mu * rho
    : x === 0 && y === 1 ? 1 + lambda * rho
    : x === 1 && y === 0 ? 1 + mu * rho
    : 1 - rho;
  return Math.max(t, 0.01); // keeps every probability positive for extreme inputs
}

export interface GoalSample { hx: number; ax: number; hg: number; ag: number }

const lfact = (n: number) => { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; };
const logPois = (k: number, l: number) => k * Math.log(l) - l - lfact(k);

/** Mean log-likelihood of the observed scorelines under the corrected model. */
export function meanLogLik(samples: GoalSample[], rho: number): number {
  if (!samples.length) return 0;
  let s = 0;
  for (const g of samples) s += logPois(g.hg, g.hx) + logPois(g.ag, g.ax) + Math.log(tau(g.hg, g.ag, g.hx, g.ax, rho));
  return s / samples.length;
}

/** Grid-search maximum-likelihood rho (profile likelihood given the already-fitted expected goals). */
export function estimateRho(samples: GoalSample[], lo = -0.3, hi = 0.1, step = 0.005): number {
  let best = 0, bestLl = meanLogLik(samples, 0);
  for (let r = lo; r <= hi + 1e-9; r += step) {
    const rho = Math.round(r * 1000) / 1000;
    const ll = meanLogLik(samples, rho);
    if (ll > bestLl) { best = rho; bestLl = ll; }
  }
  return best;
}
