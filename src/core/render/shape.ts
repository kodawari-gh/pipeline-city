import type { Rect } from './camera';
import { must } from './must';
import { SHAPE_PAD, clamp01, rectDist, unionRect } from './shapebase';
import type * as base from './shapebase';
import { contours } from './shapecontour';
import { buildField, sample } from './shapefield';
import { num } from './three/cloth/num';

type Pt = base.Pt;
type Shape = base.Shape;

const ptAt = (pts: readonly Pt[], i: number): Pt => must(pts[i], 'shape point');

// What the pointer can pick: the silhouette of a thing, not its bounding box. A `Shape` answers "how far is this point from the thing" (0 on it), so a hit test can
// be exact where the thing is big and forgiving where it is small or thin, and it can trace the thing's outline for the hover ring. Shapes come from a rectangle,
// a union of rectangles (a cable's lanes), a disc, or the alpha of the thing's own art read back once (`fieldShape`): a distance field over the pixels, so the
// outline of a lamp or a key is what you see, with a margin the caller chooses. Pure and GPU-free; `capture` (in `silhouette.ts`) is the only part that reads pixels.

export { SHAPE_PAD } from './shapebase';
export type { Pt, Shape } from './shapebase';
export { pick, pickReach } from './shapepick';
export type { Pickable } from './shapepick';

export function rectShape(r: Rect): Shape {
  return { bounds: r, dist: (x, y) => rectDist(r, x, y), outline: () => null };
}

/** Several rectangles as one thing (the lanes of a cable, the frame of the case). */
export function rectsShape(rs: Rect[]): Shape {
  if (rs.length === 1) {
    return rectShape(must(rs[0], 'shape rect'));
  }
  const bounds = unionRect(rs);
  return {
    bounds,
    dist: (x, y) => {
      let d = Infinity;
      for (const r of rs) {
        const e = rectDist(r, x, y);
        if (e < d) {
          d = e;
        }
      }
      return d;
    },
    outline: () => null,
  };
}

/** A disc (a round button): its ring is a circle. */
export function discShape(cx: number, cy: number, r: number): Shape {
  return {
    bounds: { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r },
    dist: (x, y) => Math.max(0, Math.hypot(x - cx, y - cy) - r),
    outline: (e) => {
      const n = 48,
        pts: Pt[] = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        pts.push([cx + Math.cos(a) * (r + e), cy + Math.sin(a) * (r + e)]);
      }
      return [pts];
    },
  };
}

/**
 * A cable: a polyline `pts` swept by a half width `hw[i]` at each point (the cord is thin, the plug at its end is wider). The ring is the swept band grown by `e`
 * (offset along each point's normal, with a round cap at both ends), so it runs along the cable's own edge round the bends.
 */
function pathShape(pts: readonly Pt[], hw: readonly number[]): Shape {
  const n = pts.length;
  let field: Shape | null = null;
  const w = (i: number) => hw[Math.min(i, hw.length - 1)] ?? 0;
  const pad = Math.max(...hw, 0);
  const x0 = Math.min(...pts.map((p) => p[0])) - pad,
    y0 = Math.min(...pts.map((p) => p[1])) - pad;
  const x1 = Math.max(...pts.map((p) => p[0])) + pad,
    y1 = Math.max(...pts.map((p) => p[1])) + pad;
  const dist = (x: number, y: number) => {
    let best = Infinity;
    for (let i = 0; i + 1 < n; i++) {
      const [ax, ay] = ptAt(pts, i),
        [bx, by] = ptAt(pts, i + 1),
        dx = bx - ax,
        dy = by - ay,
        l2 = dx * dx + dy * dy;
      const t = l2 ? clamp01(((x - ax) * dx + (y - ay) * dy) / l2) : 0;
      const d = Math.hypot(x - (ax + dx * t), y - (ay + dy * t)) - (w(i) + (w(i + 1) - w(i)) * t);
      if (d < best) {
        best = d;
      }
    }
    return n === 1 ? Math.hypot(x - ptAt(pts, 0)[0], y - ptAt(pts, 0)[1]) - w(0) : Math.max(0, best);
  };
  return {
    bounds: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    thickness: Math.max(1, Math.min(...hw) * 2),
    dist,
    // the ring is read from the swept band drawn into pixels, like any other art: it stays one clean contour where the plug meets the cord
    outline: (e) => (field ??= rasterBand(pts, hw, pad))?.outline(e) ?? null,
  };
}

/** The swept band of `pathShape` drawn (anti-aliased) into a grid and read as a field shape. */
function rasterBand(pts: readonly Pt[], hw: readonly number[], pad: number): Shape | null {
  const w = (i: number) => hw[Math.min(i, hw.length - 1)] ?? 0;
  const x0 = Math.min(...pts.map((p) => p[0])) - pad,
    y0 = Math.min(...pts.map((p) => p[1])) - pad;
  const x1 = Math.max(...pts.map((p) => p[0])) + pad,
    y1 = Math.max(...pts.map((p) => p[1])) + pad;
  const cell = Math.max(3, Math.min(...hw) / 3, Math.max(x1 - x0, y1 - y0) / 560);
  const m = 2,
    W = Math.ceil((x1 - x0) / cell) + 2 * m,
    H = Math.ceil((y1 - y0) / cell) + 2 * m;
  const a = new Uint8Array(W * H * 4);
  const ox = x0 - m * cell,
    oy = y0 - m * cell;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = ptAt(pts, i),
      [bx, by] = ptAt(pts, i + 1),
      dx = bx - ax,
      dy = by - ay,
      l2 = dx * dx + dy * dy,
      r = Math.max(w(i), w(i + 1)) + cell;
    const px0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - ox) / cell)),
      px1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx) + r - ox) / cell));
    const py0 = Math.max(0, Math.floor((Math.min(ay, by) - r - oy) / cell)),
      py1 = Math.min(H - 1, Math.ceil((Math.max(ay, by) + r - oy) / cell));
    for (let py = py0; py <= py1; py++) {
      for (let px = px0; px <= px1; px++) {
        const x = ox + (px + 0.5) * cell,
          y = oy + (py + 0.5) * cell;
        const t = l2 ? clamp01(((x - ax) * dx + (y - ay) * dy) / l2) : 0;
        const d = Math.hypot(x - (ax + dx * t), y - (ay + dy * t)) - (w(i) + (w(i + 1) - w(i)) * t);
        const v = Math.round(255 * clamp01(0.5 - d / cell));
        if (v > num(a, (py * W + px) * 4 + 3)) {
          a[(py * W + px) * 4 + 3] = v;
        }
      }
    }
  }
  return fieldShape({ rgba: a, w: W, h: H }, { x: ox, y: oy, w: W * cell, h: H * cell });
}

/** A cord and the plug at its end: the cord swept by `cw` / 2, then the plug's own box (a capsule along its long side, joined to the cord's end). */
export function cordShape(path: readonly Pt[], cw: number, plug: Rect): Shape {
  const cx = plug.x + plug.w / 2,
    cy = plug.y + plug.h / 2,
    r = Math.min(plug.w, plug.h) / 2,
    tall = plug.h >= plug.w,
    k = Math.abs(plug.h - plug.w) / 2;
  const a: Pt = tall ? [cx, cy - k] : [cx - k, cy],
    b: Pt = tall ? [cx, cy + k] : [cx + k, cy];
  // the plug's two ends in the order the cord runs on (no turning back on itself: that folds the ring)
  const end = must(path.at(-1), 'cord end'),
    prev = ptAt(path, Math.max(0, path.length - 2)),
    dx = end[0] - prev[0],
    dy = end[1] - prev[1];
  const [first, second] = a[0] * dx + a[1] * dy <= b[0] * dx + b[1] * dy ? [a, b] : [b, a];
  return pathShape([...path, first, second], [...path.map(() => cw / 2), r, r]);
}

/** Where a moved shape goes: x' = k x + dx, y' = k y + dy. */
export interface Placement {
  dx: number;
  dy: number;
  k?: number;
}

/** The same shape placed by x' = k x + dx, y' = k y + dy (`k` 1 is a plain move: one silhouette read from one key serves every key; art drawn small and scaled up into place has k above 1). */
export function movedShape(s: Shape, { dx, dy, k = 1 }: Placement): Shape {
  const b = s.bounds;
  return {
    bounds: { x: b.x * k + dx, y: b.y * k + dy, w: b.w * k, h: b.h * k },
    get thickness() {
      return s.thickness === undefined ? undefined : s.thickness * k;
    },
    dist: (x, y) => k * s.dist((x - dx) / k, (y - dy) / k),
    outline: (e) => s.outline(e / k)?.map((poly) => poly.map(([x, y]): Pt => [x * k + dx, y * k + dy])) ?? null,
  };
}

/** A shape built on first use (reading pixels costs a moment, and most things are never hovered): a point farther than the margin from the box never builds it. */
export function lazyShape(bounds: Rect, make: () => Shape): Shape {
  let real: Shape | null = null;
  const get = () => (real ??= make());
  return {
    get bounds() {
      return real?.bounds ?? bounds;
    },
    get thickness() {
      return real?.thickness;
    },
    dist: (x, y) => {
      const d = rectDist(bounds, x, y);
      return d > SHAPE_PAD ? d : get().dist(x, y);
    },
    outline: (e) => get().outline(e),
  };
}

/** RGBA pixels (4 bytes a pixel), `w` by `h`. */
export interface Pixels {
  rgba: ArrayLike<number>;
  w: number;
  h: number;
}

export interface FieldOpts {
  /** Alpha (0 to 255) above which a pixel is part of the silhouette. */
  threshold?: number;
}

/**
 * A silhouette from pixels. `frame` is the world rectangle they cover (so one pixel is `frame.w / w` world units).
 * Returns null when nothing is opaque.
 */
export function fieldShape({ rgba, w, h }: Pixels, frame: Rect, opts: FieldOpts = {}): Shape | null {
  const thr = opts.threshold ?? 40,
    alpha = new Uint8Array(w * h);
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = num(rgba, (y * w + x) * 4 + 3);
      alpha[y * w + x] = v;
      if (v > thr) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
  }
  if (x1 < 0) {
    return null;
  }
  const cell = frame.w / w,
    F = buildField({ alpha, w, h, frame, cell, level: thr });
  const bounds: Rect = {
    x: frame.x + x0 * cell,
    y: frame.y + y0 * cell,
    w: (x1 - x0 + 1) * cell,
    h: (y1 - y0 + 1) * cell,
  };
  const cache = new Map<number, Pt[][]>();
  return {
    bounds,
    // about how thick the thing is (a thin stroke: its width; a block: a bit more than its short side): the mean depth is a quarter of it for a stroke
    thickness: 4 * F.depth,
    dist: (x, y) => Math.max(0, sample(F, x, y)),
    outline: (e) => {
      const k = Math.round(Math.min(e, SHAPE_PAD - cell));
      const c = cache.get(k) ?? contours(F, k);
      cache.set(k, c);
      return c;
    },
  };
}
