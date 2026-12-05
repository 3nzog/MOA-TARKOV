// A pen stroke made small enough to share with the party. The relay closes the
// socket on a message over 64 KB, and the app resent the same drawing on every
// rejoin: a long stroke knocked its author out of the party over and over.
// Points are rounded to 0.1 m, the line is simplified (Ramer-Douglas-Peucker,
// 0.5 m by default — invisible on the map) and capped at 2,400 points (~55 KB).

export type StrokePt = { x: number; z: number };

export const STROKE_MAX_POINTS = 2400;

const round = (v: number) => Math.round(v * 10) / 10;

/** Distance from p to the segment a-b. */
function segDist(p: StrokePt, a: StrokePt, b: StrokePt): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.z - a.z);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
}

/** Ramer-Douglas-Peucker without recursion (long strokes would blow the stack). */
function rdp(pts: StrokePt[], tolerance: number): StrokePt[] {
  if (pts.length <= 2) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop()!;
    let far = -1;
    let farDist = tolerance;
    for (let i = lo + 1; i < hi; i++) {
      const d = segDist(pts[i], pts[lo], pts[hi]);
      if (d > farDist) {
        far = i;
        farDist = d;
      }
    }
    if (far !== -1) {
      keep[far] = 1;
      stack.push([lo, far], [far, hi]);
    }
  }
  return pts.filter((_, i) => keep[i] === 1);
}

export function simplifyStroke(pts: StrokePt[], tolerance = 0.5, maxPoints = STROKE_MAX_POINTS): StrokePt[] {
  const rounded: StrokePt[] = [];
  for (const p of pts) {
    const q = { x: round(p.x), z: round(p.z) };
    const last = rounded[rounded.length - 1];
    if (!last || last.x !== q.x || last.z !== q.z) rounded.push(q);
  }
  let tol = tolerance;
  let out = rdp(rounded, tol);
  // Still too many (a very long scribble): simplify harder until it fits.
  while (out.length > maxPoints && tol < 64) {
    tol *= 2;
    out = rdp(rounded, tol);
  }
  if (out.length > maxPoints) {
    const step = out.length / maxPoints;
    out = Array.from({ length: maxPoints }, (_, i) => out[Math.min(out.length - 1, Math.round(i * step))]);
  }
  return out;
}
