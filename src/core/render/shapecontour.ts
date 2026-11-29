import type { Pt } from './shapebase';
import { cellAt } from './shapefield';
import type * as fieldTypes from './shapefield';

type Field = fieldTypes.Field;

// The closed contours of a distance field, by marching squares (the hover ring of `fieldShape` in `shape.ts`).

// For each corner pattern, the cell edges (0 top, 1 right, 2 bottom, 3 left) a contour segment joins. Corner bits: top-left 1, top-right 2, bottom-right 4, bottom-left 8.
const SEGS: [number, number][][] = [
  [],
  [[3, 0]],
  [[0, 1]],
  [[3, 1]],
  [[1, 2]],
  [
    [3, 0],
    [1, 2],
  ],
  [[0, 2]],
  [[3, 2]],
  [[2, 3]],
  [[0, 2]],
  [
    [0, 1],
    [2, 3],
  ],
  [[1, 2]],
  [[3, 1]],
  [[0, 1]],
  [[3, 0]],
  [],
];

/** The segments between edge points: `points` places each edge's point, `seg` joins two edges, `touch` lists the segments at an edge. */
interface Lines {
  points: Map<number, Pt>;
  seg: [number, number][];
  touch: Map<number, number[]>;
}

/** Point `i` of a polyline (the callers stay inside it). */
const pointAt = (pts: Pt[], i: number): Pt => pts[i] ?? [0, 0];

/** The point between `i` and `j` farthest from the line through them: its index (-1 when there is none) and its distance. */
function worstBetween(pts: Pt[], i: number, j: number) {
  const [ax, ay] = pointAt(pts, i),
    [bx, by] = pointAt(pts, j),
    dx = bx - ax,
    dy = by - ay,
    len = Math.hypot(dx, dy) || 1;
  let worst = -1,
    index = -1;
  for (let k = i + 1; k < j; k++) {
    const [x, y] = pointAt(pts, k);
    const d = Math.abs((x - ax) * dy - (y - ay) * dx) / len;
    if (d > worst) {
      worst = d;
      index = k;
    }
  }
  return { worst, index };
}

/** Douglas-Peucker on an open polyline: the points that matter within `eps`. */
function simplify(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) {
    return pts;
  }
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  for (let span = stack.pop(); span !== undefined; span = stack.pop()) {
    const [i, j] = span;
    const { worst, index } = worstBetween(pts, i, j);
    if (worst > eps) {
      keep[index] = 1;
      stack.push([i, index], [index, j]);
    }
  }
  return pts.filter((_, k) => keep[k] === 1);
}

/**
 * Names the edge `side` of cell (r, c), placing its point at level `e` the first time. An edge is identified by its cell corner and its direction (0 horizontal,
 * 1 vertical), so two neighbouring cells name it the same.
 */
function edgeNamer(F: Field, e: number, points: Map<number, Pt>) {
  const { cols, f, cell } = F;
  const px = (c: number) => F.x + (c + 0.5) * cell,
    py = (r: number) => F.y + (r + 0.5) * cell;
  return (r: number, c: number, side: number): number => {
    const vertical = side === 1 || side === 3,
      r0 = side === 2 ? r + 1 : r,
      c0 = side === 1 ? c + 1 : c,
      r1 = vertical ? r0 + 1 : r0,
      c1 = vertical ? c0 : c0 + 1,
      id = 2 * (r0 * cols + c0) + Number(vertical);
    if (!points.has(id)) {
      const a = cellAt(f, r0 * cols + c0),
        b = cellAt(f, r1 * cols + c1),
        t = a === b ? 0.5 : (e - a) / (b - a);
      points.set(id, [px(c0) + (px(c1) - px(c0)) * t, py(r0) + (py(r1) - py(r0)) * t]);
    }
    return id;
  };
}

/** The corner pattern of the cell whose top-left corner is grid cell `i`: a corner's bit is set where it is inside the level `e`. */
function pattern({ f, cols }: Field, e: number, i: number): number {
  const bit = (j: number, value: number) => (cellAt(f, j) < e ? value : 0);
  return bit(i, 1) | bit(i + 1, 2) | bit(i + cols + 1, 4) | bit(i + cols, 8);
}

/** The list of segments at edge `id`, made on first use. */
function segmentsAt(touch: Map<number, number[]>, id: number): number[] {
  const list = touch.get(id) ?? [];
  touch.set(id, list);
  return list;
}

/** Every cell's segments at level `e`. */
function march(F: Field, e: number): Lines {
  const points = new Map<number, Pt>(),
    seg: [number, number][] = [],
    touch = new Map<number, number[]>();
  const edge = edgeNamer(F, e, points);
  for (let r = 0; r < F.rows - 1; r++) {
    for (let c = 0; c < F.cols - 1; c++) {
      for (const [s0, s1] of SEGS[pattern(F, e, r * F.cols + c)] ?? []) {
        const a = edge(r, c, s0),
          b = edge(r, c, s1),
          i = seg.length;
        seg.push([a, b]);
        segmentsAt(touch, a).push(i);
        segmentsAt(touch, b).push(i);
      }
    }
  }
  return { points, seg, touch };
}

/** The polygon through segment `i` and every unused segment joined on at its end; marks them used. */
function chain({ points, seg, touch }: Lines, i: number, used: Uint8Array): Pt[] {
  used[i] = 1;
  const point = (id: number): Pt => points.get(id) ?? [0, 0];
  const [first, second] = seg[i] ?? [0, 0];
  const poly: Pt[] = [point(first)];
  let cur = second;
  for (;;) {
    poly.push(point(cur));
    const next = (touch.get(cur) ?? []).find((j) => used[j] === 0);
    if (next === undefined) {
      return poly;
    }
    used[next] = 1;
    const [a, b] = seg[next] ?? [0, 0];
    cur = a === cur ? b : a;
  }
}

/** The area inside a closed polygon (its last point is its first). */
function areaOf(poly: Pt[]): number {
  let twice = 0;
  for (let k = 0; k < poly.length - 1; k++) {
    const [ax, ay] = pointAt(poly, k),
      [bx, by] = pointAt(poly, k + 1);
    twice += ax * by - bx * ay;
  }
  return Math.abs(twice) / 2;
}

/** A closed loop simplified: split at the point farthest from the start so each half is a proper polyline. */
function ringOf(poly: Pt[], eps: number): Pt[] {
  const [sx, sy] = pointAt(poly, 0);
  let far = 1,
    best = -1;
  for (let k = 1; k < poly.length - 1; k++) {
    const [x, y] = pointAt(poly, k);
    const d = Math.hypot(x - sx, y - sy);
    if (d > best) {
      best = d;
      far = k;
    }
  }
  return [...simplify(poly.slice(0, far + 1), eps), ...simplify(poly.slice(far), eps).slice(1)];
}

/** The closed contours of the field at level `e` (world units outside the edge), each a polygon of points on the cell edges, simplified; specks and pinholes under two cells across are dropped. */
export function contours(F: Field, e: number): Pt[][] {
  const lines = march(F, e),
    used = new Uint8Array(lines.seg.length),
    out: Pt[][] = [];
  for (let i = 0; i < used.length; i++) {
    if (used[i] === 1) {
      continue;
    }
    const poly = chain(lines, i, used);
    if (areaOf(poly) < 4 * F.cell * F.cell) {
      continue;
    }
    const ring = ringOf(poly, F.cell * 0.3);
    if (ring.length > 3) {
      out.push(ring);
    }
  }
  return out;
}
