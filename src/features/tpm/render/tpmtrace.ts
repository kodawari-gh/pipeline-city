// The shapes of the TPM module's copper runs (`tpmcopper.ts`): polylines at 0, 45 and 90 degrees.
import { must } from '../../board/render/layout/geoBase';

export type Pt = readonly [number, number];

const same = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
/** Point `i` of a polyline, which must exist. */
const ptAt = (pts: Pt[], i: number): Pt => must(pts.at(i), `point ${i} of a run`);

/** The polyline without repeated or collinear points. */
export function clean(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    if (out.length === 0 || !same(ptAt(out, -1), p)) {
      out.push(p);
    }
  }
  return out.filter((b, i) => {
    if (i === 0 || i === out.length - 1) {
      return true;
    }
    const a = ptAt(out, i - 1),
      d = ptAt(out, i + 1);
    return Math.abs((b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0])) > 1e-6;
  });
}
/** Each right-angle bend cut by a 45-degree run `c` along each leg, as a router chamfers it. */
export function chamfer(pts: Pt[], c = 5): Pt[] {
  const out: Pt[] = [ptAt(pts, 0)];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = ptAt(pts, i - 1),
      b = ptAt(pts, i),
      d = ptAt(pts, i + 1);
    const [ux, uy] = [b[0] - a[0], b[1] - a[1]],
      [vx, vy] = [d[0] - b[0], d[1] - b[1]],
      lu = Math.hypot(ux, uy),
      lv = Math.hypot(vx, vy);
    if (Math.abs(ux * vx + uy * vy) < 1e-6) {
      out.push([b[0] - (ux / lu) * c, b[1] - (uy / lu) * c], [b[0] + (vx / lv) * c, b[1] + (vy / lv) * c]);
    } else {
      out.push(b);
    }
  }
  out.push(ptAt(pts, -1));
  return out;
}
/** From p straight along y, then 45 degrees into q. */
export const drop = (p: Pt, q: Pt): Pt[] => [p, [p[0], q[1] - Math.abs(q[0] - p[0])], q];
/** From `p` down to `y0`, 45 degrees over to the lane at `x`, down the lane between the near row's pads, then 45 degrees into `q` on the far row. */
export const lane = (p: Pt, { y0, x }: { y0: number; x: number }, q: Pt): Pt[] => [
  p,
  [p[0], y0],
  [x, y0 + Math.abs(x - p[0])],
  [x, q[1] - Math.abs(q[0] - x)],
  q,
];
