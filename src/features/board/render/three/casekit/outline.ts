// The outlines the case kit cuts its shapes from (casekit3d.ts): rects with rounded or chamfered corners, the parts of an outline, wall
// spans, and the coarse outline of a lower detail level. Layout rects come in (y down), world points come out (y up).
import { Path, Shape, Vector2 } from 'three';
import { LOW_TOL, SEG } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import type * as casedecorTypes from '@/features/room/render/shell/casedecor';

export const NONE: casedecorTypes.Cuts = [0, 0, 0, 0];

/** A corner of a rect: its point, the way into the rect along x and y, its chamfer, and whether the walk comes into it along y. */
interface Corner {
  cx: number;
  cy: number;
  dx: number;
  dy: number;
  cut: number;
  yFirst: boolean;
}

/** One corner of an outline: sharp, chamfered at 45 degrees (its `cut`), or rounded by `rounding` in `seg` steps. */
function cornerPts({ cx, cy, dx, dy, cut, yFirst }: Corner, rounding: number, seg: number): Vector2[] {
  const d = cut > 0 ? cut : rounding;
  if (d <= 0) {
    return [new Vector2(cx, -cy)];
  }
  const alongY: [number, number] = [cx, cy + dy * d],
    alongX: [number, number] = [cx + dx * d, cy];
  const [a, b] = yFirst ? [alongY, alongX] : [alongX, alongY];
  if (cut > 0) {
    return [new Vector2(a[0], -a[1]), new Vector2(b[0], -b[1])];
  }
  return Array.from({ length: seg + 1 }, (_, i) => {
    const t = i / seg,
      u = 1 - t;
    return new Vector2(u * u * a[0] + 2 * u * t * cx + t * t * b[0], -(u * u * a[1] + 2 * u * t * cy + t * t * b[1]));
  });
}

/** The outline of a layout rect as world points (y up), clockwise in the layout: a corner with a cut is chamfered at 45 degrees, the others rounded by `r`. */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: its tests and many part files give these positionally
export function outlinePts(
  rc: geometryTypes.RectLike,
  r: number,
  cuts: casedecorTypes.Cuts = NONE,
  seg: number = SEG.corner,
): Vector2[] {
  const { x, y, w, h } = rc,
    rr = Math.max(0, Math.min(r, w / 2, h / 2)),
    [tl, tr, br, bl] = cuts;
  // (the walk comes into the top left and the bottom right along y)
  const corners: Corner[] = [
    { cx: x, cy: y, dx: 1, dy: 1, cut: tl, yFirst: true },
    { cx: x + w, cy: y, dx: -1, dy: 1, cut: tr, yFirst: false },
    { cx: x + w, cy: y + h, dx: -1, dy: -1, cut: br, yFirst: true },
    { cx: x, cy: y + h, dx: 1, dy: -1, cut: bl, yFirst: false },
  ];
  return corners.flatMap((c) => cornerPts(c, rr, seg));
}

export const shapeOf = (pts: Vector2[], holes: Vector2[][] = []): Shape => {
  const s = new Shape(pts);
  for (const h of holes) {
    s.holes.push(new Path(h));
  }
  return s;
};

/** A convex outline cut by a line: the points `inside` it stay, and each edge that crosses it gets the point where they `meet`. */
function clipHalf(
  pts: Vector2[],
  inside: (p: Vector2) => boolean,
  meet: (p: Vector2, q: Vector2) => Vector2,
): Vector2[] {
  const out: Vector2[] = [];
  for (const [i, p] of pts.entries()) {
    const q = pts[(i + 1) % pts.length] ?? p;
    if (inside(p)) {
      out.push(p.clone());
    }
    if (inside(p) !== inside(q)) {
      out.push(meet(p, q));
    }
  }
  return out;
}

/** The part of a convex outline (world points) above (`keep` +1) or below (-1) the world height `y`: the top and the floor of a body. */
export function clipY(pts: Vector2[], y: number, keep: 1 | -1): Vector2[] {
  return clipHalf(
    pts,
    (p) => (p.y - y) * keep >= 0,
    (p, q) => {
      const t = (y - p.y) / (q.y - p.y);
      return new Vector2(p.x + (q.x - p.x) * t, y);
    },
  );
}

/** The part of a convex outline (world points) east (`keep` +1) or west (-1) of `x`: the pieces beside an opening in the top or the floor. */
export function clipX(pts: Vector2[], x: number, keep: 1 | -1): Vector2[] {
  return clipHalf(
    pts,
    (p) => (p.x - x) * keep >= 0,
    (p, q) => {
      const t = (x - p.x) / (q.x - p.x);
      return new Vector2(x, p.y + (q.y - p.y) * t);
    },
  );
}

/** A point of a wall across x, as `wallX` lays its outlines out: layout `y` and depth `z`. */
export const wallPt = (y: number, z: number): Vector2 => new Vector2(z, -y);

const CIRCLE_SIDES = 48;
/** A round opening in a wall across x, a true circle (`wallX`'s rounded span bulges at its diagonals past a round grille). */
export const wallCircle = (y: number, z: number, r: number): Vector2[] =>
  Array.from({ length: CIRCLE_SIDES }, (_, k) => {
    const a = (k / CIRCLE_SIDES) * Math.PI * 2;
    return wallPt(y + Math.sin(a) * r, z + Math.cos(a) * r);
  });

export const grow = (r: geometryTypes.RectLike, e: number): geometryTypes.RectLike => ({
  x: r.x - e,
  y: r.y - e,
  w: r.w + 2 * e,
  h: r.h + 2 * e,
});

export const growCuts = ([tl, tr, br, bl]: casedecorTypes.Cuts, e: number): casedecorTypes.Cuts => {
  const one = (v: number): number => (v > 0 ? Math.max(1, v + e * 0.6) : 0);
  return [one(tl), one(tr), one(br), one(bl)];
};

/** A span across a wall that runs along x: layout y from `y0` to `y1`, depth from `z0` to `z1`. */
export interface Span {
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  r?: number;
}
export const spanPts = (s: Span): Vector2[] =>
  outlinePts({ x: s.z0, y: s.y0, w: s.z1 - s.z0, h: s.y1 - s.y0 }, s.r ?? 0);

/** A rounded slot in a `plateY` sheet, `w` by `d` from the point (`x`, `z`), as its (x, z) outline. */
export const flatSlot = ({ x, z, w, d }: { x: number; z: number; w: number; d: number }): Vector2[] =>
  outlinePts({ x, y: -z - d, w, h: d }, Math.min(w, d) / 2);

/** Whether an outline's last point repeats its first. */
export function isClosed(pts: readonly Vector2[]): boolean {
  const [first] = pts,
    last = pts.at(-1);
  return pts.length > 1 && first !== undefined && last !== undefined && first.distanceTo(last) < 1e-6;
}

/** The test for a point that stands on the bounds of the outline `p`. */
function onBoundsOf(p: readonly Vector2[]): (q: Vector2) => boolean {
  const xs = p.map((q) => q.x),
    ys = p.map((q) => q.y);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const e = 1e-6 * (x1 - x0 + y1 - y0);
  return (q) => q.x - x0 <= e || x1 - q.x <= e || q.y - y0 <= e || y1 - q.y <= e;
}

/** The point of `walk` between `a` and `b` that stands farthest, and more than `tol`, off the line between those two; -1 where none does. */
function farthest(walk: readonly Vector2[], [a, b]: readonly [number, number], tol: number): number {
  const from = walk[a],
    to = walk[b];
  if (!from || !to) {
    return -1;
  }
  const dx = to.x - from.x,
    dy = to.y - from.y,
    len = Math.hypot(dx, dy);
  let at = -1,
    worst = tol;
  for (const [k, q] of walk.slice(a + 1, b).entries()) {
    const d = len > 0 ? Math.abs((q.x - from.x) * dy - (q.y - from.y) * dx) / len : q.distanceTo(from);
    if (d > worst) {
      worst = d;
      at = a + 1 + k;
    }
  }
  return at;
}

/**
 * A closed outline for a lower detail level: the points that stand less than `tol` off the line between the points kept round them are left
 * out (a small rounded corner becomes a chamfer, a round hole keeps about half its sides). Every point on the outline's bounds stays, so
 * its size does not change.
 */
export function coarse(pts: readonly Vector2[], tol: number = LOW_TOL): Vector2[] {
  const p = isClosed(pts) ? pts.slice(0, -1) : [...pts];
  if (p.length <= 4) {
    return p;
  }
  const onBounds = onBoundsOf(p);
  const first = p.findIndex((q) => onBounds(q)),
    walk = [...p.slice(first), ...p.slice(0, first), ...p.slice(first, first + 1)],
    keep = walk.map((q) => onBounds(q));
  const cut = (a: number, b: number): void => {
    const at = farthest(walk, [a, b], tol);
    if (at < 0) {
      return;
    }
    keep[at] = true;
    cut(a, at);
    cut(at, b);
  };
  for (let a = 0, b = 1; b < walk.length; b++) {
    if (keep[b] === true) {
      cut(a, b);
      a = b;
    }
  }
  return walk.slice(0, -1).filter((_, i) => keep[i] === true);
}
