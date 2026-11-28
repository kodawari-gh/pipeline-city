// A flat outline meshed into near-even triangles (pattern.ts): a jittered triangle lattice inside it, then Delaunay. Pure maths.

import { pointOf as sharedPointOf } from './polyline';
import type * as polylineTypes from './polyline';
import { num } from './num';

// a local binding: the loader the bake runs on reads an imported one through a getter, too slow for these loops
const pointOf = sharedPointOf;

type Corners = readonly [number, number, number];
interface Tri {
  a: number;
  b: number;
  c: number;
  /** The circle through its corners: its middle, and its radius squared. */
  x: number;
  y: number;
  r: number;
}

/** A side's name by its two points, the same either way round. */
export const sideKey = (u: number, v: number): string => (u < v ? `${u},${v}` : `${v},${u}`);

/** The box round the points: x0, y0, x1, y1. */
function bounds(pts: readonly polylineTypes.P2[]): [number, number, number, number] {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

function inside(poly: readonly polylineTypes.P2[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = pointOf(poly, i),
      [xj, yj] = pointOf(poly, j);
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      hit = !hit;
    }
  }
  return hit;
}

function edgeDist(poly: readonly polylineTypes.P2[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = pointOf(poly, j),
      [bx, by] = pointOf(poly, i),
      dx = bx - ax,
      dy = by - ay,
      l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

/** The triangle of three points, wound counter-clockwise, with its circle. */
function circled(P: readonly polylineTypes.P2[], [a, b, c]: Corners): Tri {
  const [ax, ay] = pointOf(P, a),
    [bx, by] = pointOf(P, b),
    [cx, cy] = pointOf(P, c);
  const D = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  const a2 = ax * ax + ay * ay,
    b2 = bx * bx + by * by,
    c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / D,
    uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / D;
  const r = (ax - ux) ** 2 + (ay - uy) ** 2;
  return D < 0 ? { a, b: c, c: b, x: ux, y: uy, r } : { a, b, c, x: ux, y: uy, r };
}

/** Flips each side of a broken triangle in `open`: one that two of them share drops out, so the rim of the hole stays. */
function flipSides(open: Map<string, [number, number]>, t: Tri): void {
  for (const [u, v] of [
    [t.a, t.b],
    [t.b, t.c],
    [t.c, t.a],
  ] as const) {
    const k = sideKey(u, v);
    if (open.has(k)) {
      open.delete(k);
    } else {
      open.set(k, [u, v]);
    }
  }
}

/** The triangles with the point `i` added: those whose circle holds it break, and the rim of the hole joins to it. */
function insert(P: readonly polylineTypes.P2[], tris: readonly Tri[], i: number): Tri[] {
  const [px, py] = pointOf(P, i),
    keep: Tri[] = [],
    open = new Map<string, [number, number]>();
  for (const t of tris) {
    if ((px - t.x) ** 2 + (py - t.y) ** 2 < t.r * (1 + 1e-9)) {
      flipSides(open, t);
    } else {
      keep.push(t);
    }
  }
  for (const [u, v] of open.values()) {
    keep.push(circled(P, [u, v, i]));
  }
  return keep;
}

/** Delaunay triangles of the points (Bowyer-Watson), each wound counter-clockwise. */
function delaunay(pts: readonly polylineTypes.P2[]): number[] {
  const [x0, y0, x1, y1] = bounds(pts);
  const d = Math.max(x1 - x0, y1 - y0) * 20 + 1,
    mx = (x0 + x1) / 2,
    my = (y0 + y1) / 2,
    n = pts.length;
  // one triangle round them all to start from; its corners drop out at the end
  const P: polylineTypes.P2[] = [...pts, [mx - d, my - d], [mx + d, my - d], [mx, my + d]];
  let tris = [circled(P, [n, n + 1, n + 2])];
  for (let i = 0; i < n; i++) {
    tris = insert(P, tris, i);
  }
  return tris.flatMap((t) => (t.a < n && t.b < n && t.c < n ? [t.a, t.b, t.c] : []));
}

/** A small, fixed jitter for a lattice point (no two runs differ; no four points lie on one circle). */
const jitter = (i: number, j: number, k: number): number => {
  const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43_758.5453;
  return s - Math.floor(s) - 0.5;
};

/** Mesh a flat outline (no point repeated) at spacing `h`: the outline's points, a triangle lattice inside kept clear of it, Delaunay. */
export function meshOutline(
  outline: readonly polylineTypes.P2[],
  h: number,
): { pts: polylineTypes.P2[]; tris: number[] } {
  const [x0, y0, x1, y1] = bounds(outline);
  const pts: polylineTypes.P2[] = [...outline],
    row = (h * Math.sqrt(3)) / 2;
  for (let j = 0, y = y0 + row / 2; y < y1; j++, y += row) {
    for (let i = 0, x = x0 + (j % 2 ? h / 2 : 0); x < x1; i++, x += h) {
      const px = x + 0.04 * h * jitter(i, j, 0),
        py = y + 0.04 * h * jitter(i, j, 1);
      if (inside(outline, px, py) && edgeDist(outline, px, py) > 0.6 * h) {
        pts.push([px, py]);
      }
    }
  }
  const all = delaunay(pts),
    tris: number[] = [];
  for (let t = 0; t < all.length; t += 3) {
    const [i, j, k] = [num(all, t), num(all, t + 1), num(all, t + 2)],
      a = pointOf(pts, i),
      b = pointOf(pts, j),
      c = pointOf(pts, k);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (area > 1e-6 * h * h && inside(outline, (a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3)) {
      tris.push(i, j, k);
    }
  }
  return { pts, tris };
}
