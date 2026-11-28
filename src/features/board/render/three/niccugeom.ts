// The copper's polylines (niccopper.ts, accelcopper.ts): cleaned, chamfered, and jogged by 45 degrees.
import { must } from '../../../../core/render/must';
import type { Pt } from './niccutypes';

const same = (a: Pt, b: Pt): boolean => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
const at = (pts: Pt[], i: number): Pt => must(pts.at(i), 'copper point');

/** The polyline without repeated or collinear points. */
export function clean(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const last = out.at(-1);
    if (last === undefined || !same(last, p)) {
      out.push(p);
    }
  }
  return out.filter((b, i) => {
    if (i === 0 || i === out.length - 1) {
      return true;
    }
    const a = at(out, i - 1),
      d = at(out, i + 1);
    return Math.abs((b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0])) > 1e-9;
  });
}

/** The bend at `b` (from `a`, on to `d`): its two 45-degree points when it is a right angle, itself otherwise. */
function bend(a: Pt, b: Pt, d: Pt): { square: boolean; cut: (c: number) => [Pt, Pt] } {
  const ux = b[0] - a[0],
    uy = b[1] - a[1],
    vx = d[0] - b[0],
    vy = d[1] - b[1],
    lu = Math.hypot(ux, uy),
    lv = Math.hypot(vx, vy);
  return {
    square: Math.abs(ux * vx + uy * vy) < 1e-9,
    cut: (c) => {
      const k = Math.min(c, lu / 3, lv / 3);
      return [
        [b[0] - (ux / lu) * k, b[1] - (uy / lu) * k],
        [b[0] + (vx / lv) * k, b[1] + (vy / lv) * k],
      ];
    },
  };
}

/** Each right-angle bend cut by a 45-degree run along each leg (at most a third of the shorter leg), as a router chamfers it. */
export function chamfer(pts: Pt[], c = 0.22): Pt[] {
  const out: Pt[] = [at(pts, 0)];
  for (let i = 1; i < pts.length - 1; i++) {
    const b = at(pts, i),
      turn = bend(at(pts, i - 1), b, at(pts, i + 1));
    if (turn.square) {
      out.push(...turn.cut(c));
    } else {
      out.push(b);
    }
  }
  out.push(at(pts, -1));
  return out;
}

/** Along y from p to `yj`, 45 degrees over to x = `t`, on along y to `y1`. */
export const southJog = (p: Pt, { yj, t, y1 }: { yj: number; t: number; y1: number }): Pt[] => [
  p,
  [p[0], yj],
  [t, yj + Math.abs(t - p[0])],
  [t, y1],
];
/** Along x from p to `xj`, 45 degrees over to y = `t`, on along x to `x1` (east or west, as `x1` lies). */
export const xJog = (p: Pt, { xj, t, x1 }: { xj: number; t: number; x1: number }): Pt[] => [
  p,
  [xj, p[1]],
  [xj + Math.sign(x1 - xj) * Math.abs(t - p[1]), t],
  [x1, t],
];
