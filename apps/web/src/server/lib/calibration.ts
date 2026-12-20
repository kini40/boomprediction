/** Isotonic calibration: maps a raw model probability to the frequency actually observed for similar predictions. */
export type Curve = [number, number][];

/** Pool-adjacent-violators fit of y (0/1) against p; returns at most `maxPoints` (p, observed) points. */
export function fitIsotonic(ps: number[], ys: number[], maxPoints = 40): Curve {
  const order = ps.map((_, i) => i).sort((a, b) => ps[a] - ps[b]);
  const blocks: { sp: number; sy: number; n: number }[] = [];
  for (const i of order) {
    blocks.push({ sp: ps[i], sy: ys[i], n: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1], a = blocks[blocks.length - 2];
      if (a.sy / a.n <= b.sy / b.n) break;
      a.sp += b.sp; a.sy += b.sy; a.n += b.n; blocks.pop();
    }
  }
  const pts: Curve = blocks.map((b) => [b.sp / b.n, b.sy / b.n]);
  if (pts.length <= maxPoints) return pts;
  const out: Curve = [];
  for (let i = 0; i < maxPoints; i++) out.push(pts[Math.round((i * (pts.length - 1)) / (maxPoints - 1))]);
  return out;
}

export function applyCurve(curve: Curve | undefined, p: number): number {
  if (!curve || curve.length === 0) return p;
  if (p <= curve[0][0]) return curve[0][1];
  const last = curve[curve.length - 1];
  if (p >= last[0]) return last[1];
  for (let i = 1; i < curve.length; i++) {
    const [x1, y1] = curve[i];
    if (p <= x1) {
      const [x0, y0] = curve[i - 1];
      return x1 === x0 ? y1 : y0 + ((y1 - y0) * (p - x0)) / (x1 - x0);
    }
  }
  return p;
}

export const brier = (ps: number[], ys: number[]) => ps.reduce((s, p, i) => s + (p - ys[i]) ** 2, 0) / Math.max(1, ps.length);
