// Contact between still things, worked out once as the scene is built. A depth map (depthmap.ts) holds the surfaces already placed, seen along
// one axis, so the next thing can be set down on them (`settle`) and pressed into them (`conform`): a pillow on the mattress leans on the pillow
// behind it, flattened where they meet. A taut outline (`Taut`) is where cloth lies over a solid: round its convex hull, never into it. Pure
// maths on geometry already in place (`bake`); no DOM.
import type { BufferGeometry, Mesh } from 'three';

export { DepthMap } from './depthmap';
export type { V3 } from './depthmap';

/** A mesh's own transform moved into its geometry: its vertices are then where it stands (the depth maps read them so). */
export function bake(m: Mesh): BufferGeometry {
  m.updateMatrix();
  m.geometry.applyMatrix4(m.matrix);
  m.position.set(0, 0, 0);
  m.rotation.set(0, 0, 0);
  m.scale.set(1, 1, 1);
  return m.geometry;
}

/**
 * Where a taut cloth lies over a solid, in a cross-section: the convex hull of the section's points, walked clockwise (y up) from the point
 * nearest `from` to the point nearest `to` (over the top, for a cloth hung over it), then pushed out by `offset` (half the cloth's thickness and
 * a gap). `at(s)` is the point `s` along it and its outward normal; past the end it runs on straight.
 */
export class Taut {
  private readonly pts: [number, number][] = [];
  private readonly nrm: [number, number][] = [];
  private readonly len: number[] = [];

  constructor(
    points: readonly (readonly [number, number])[],
    walk: { from: readonly [number, number]; to: readonly [number, number]; offset: number },
  ) {
    const { from, to, offset } = walk;
    const hull = convexHull(points);
    const near = (q: readonly [number, number]) =>
      hull.reduce(
        (b, p, i) =>
          Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.hypot(hull[b]![0] - q[0], hull[b]![1] - q[1]) ? i : b,
        0,
      );
    // the hull runs counter-clockwise: walk it backwards
    const n = hull.length,
      a = near(from),
      b = near(to),
      chain: [number, number][] = [];
    for (let i = a; ; i = (i - 1 + n) % n) {
      chain.push(hull[i]!);
      if (i === b || chain.length > n) {
        break;
      }
    }
    // each point's outward normal: the left of the way on (clockwise round a convex shape), averaged with the way in
    const seg = (i: number): [number, number] => {
      const p = chain[i]!,
        q = chain[i + 1]!,
        l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
    };
    let s = 0;
    for (let i = 0; i < chain.length; i++) {
      const na = i > 0 ? seg(i - 1) : seg(0),
        nb = i < chain.length - 1 ? seg(i) : seg(chain.length - 2);
      const nx = na[0] + nb[0],
        ny = na[1] + nb[1],
        l = Math.hypot(nx, ny) || 1,
        cos = Math.max(0.3, (na[0] * nb[0] + na[1] * nb[1] + 1) / 2) ** 0.5;
      // (out far enough at a corner that the offset is the same on both faces)
      const p: [number, number] = [chain[i]![0] + ((nx / l) * offset) / cos, chain[i]![1] + ((ny / l) * offset) / cos];
      if (i > 0) {
        s += Math.hypot(p[0] - this.pts[i - 1]![0], p[1] - this.pts[i - 1]![1]);
      }
      this.pts.push(p);
      this.nrm.push([nx / l, ny / l]);
      this.len.push(s);
    }
  }

  /** The length of the walk. */
  get length(): number {
    return this.len.at(-1)!;
  }

  /** The point `s` along the walk and the outward normal there. */
  at(s: number): { x: number; y: number; nx: number; ny: number } {
    const L = this.len,
      last = L.length - 1;
    if (s >= L[last]!) {
      const p = this.pts[last]!,
        q = this.pts[last - 1]!,
        l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1,
        e = s - L[last]!,
        n = this.nrm[last]!;
      return { x: p[0] + ((p[0] - q[0]) / l) * e, y: p[1] + ((p[1] - q[1]) / l) * e, nx: n[0], ny: n[1] };
    }
    if (s <= 0) {
      const p = this.pts[0]!,
        q = this.pts[1]!,
        l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
        n = this.nrm[0]!;
      return { x: p[0] + ((q[0] - p[0]) / l) * s, y: p[1] + ((q[1] - p[1]) / l) * s, nx: n[0], ny: n[1] };
    }
    let lo = 0,
      hi = last;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (L[m]! <= s) {
        lo = m;
      } else {
        hi = m;
      }
    }
    const seg = L[hi]! - L[lo]! || 1,
      t = (s - L[lo]!) / seg,
      p = this.pts[lo]!,
      q = this.pts[hi]!;
    // a face's own normal along it, turning to the corner's only near each end (over the length of the face beyond, at most half its own)
    const own = [-(q[1] - p[1]) / seg, (q[0] - p[0]) / seg],
      na = this.nrm[lo]!,
      nb = this.nrm[hi]!;
    const bLo = Math.min(seg / 2, lo > 0 ? L[lo]! - L[lo - 1]! : seg / 2),
      bHi = Math.min(seg / 2, hi < last ? L[hi + 1]! - L[hi]! : seg / 2);
    const wa = Math.max(0, 1 - (s - L[lo]!) / (bLo || 1)),
      wb = Math.max(0, 1 - (L[hi]! - s) / (bHi || 1));
    const nx = own[0]! + wa * (na[0] - own[0]!) + wb * (nb[0] - own[0]!),
      ny = own[1]! + wa * (na[1] - own[1]!) + wb * (nb[1] - own[1]!),
      l = Math.hypot(nx, ny) || 1;
    return { x: p[0] + (q[0] - p[0]) * t, y: p[1] + (q[1] - p[1]) * t, nx: nx / l, ny: ny / l };
  }
}

/** The convex hull of points, counter-clockwise (y up), no point on an edge twice. */
export function convexHull(points: readonly (readonly [number, number])[]): [number, number][] {
  const p = [...points].map((q) => [q[0], q[1]] as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) {
    return p;
  }
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [],
    upper: [number, number][] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower.at(-2)!, lower.at(-1)!, q) <= 0) {
      lower.pop();
    }
    lower.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]!;
    while (upper.length >= 2 && cross(upper.at(-2)!, upper.at(-1)!, q) <= 0) {
      upper.pop();
    }
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Points round a quarter (or any part) of a circle, in `n` steps. `sweep`: the angles (radians, counter-clockwise from +x). */
export function arc(
  circle: { x: number; y: number; r: number },
  sweep: { from: number; to: number },
  n = 8,
): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = sweep.from + ((sweep.to - sweep.from) * i) / n;
    return [circle.x + circle.r * Math.cos(a), circle.y + circle.r * Math.sin(a)] as [number, number];
  });
}
