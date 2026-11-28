// The rays of `occlusion.ts` against the cloth's triangles: a uniform grid of the triangles, walked cell by cell along a ray. Pure maths.
import { num } from './num';

/** A uniform grid of the triangles: each cell's first entry in `items` (counting sort), the triangles by cell. */
export interface Grid {
  x0: number;
  y0: number;
  z0: number;
  inv: number;
  nx: number;
  ny: number;
  nz: number;
  start: Int32Array;
  items: Int32Array;
}

/** The triangles: three values a point, three points a triangle. */
export interface Soup {
  pos: Float32Array;
  tris: Uint32Array;
}

/** A box: x0, y0, z0, x1, y1, z1. */
export type Box = readonly [number, number, number, number, number, number];

/** A ray from (ox, oy, oz) along unit (dx, dy, dz). */
interface Ray {
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
}

/** What a ray's walk through the grid asks: the triangles (`triangleEdges`), the ray, and which triangles it must skip. */
export interface Cast {
  grid: Grid;
  tri: Float64Array;
  ray: Ray;
  /** The ray's own number: a triangle marked with it in `seen` was already asked. */
  id: number;
  seen: Int32Array;
  /** The point cast from: a triangle marked with it in `mine` is its own. */
  point: number;
  mine: Int32Array;
  /** A hit nearer than this does not count. */
  skin: number;
}

/** Each cell's count becomes the running total up to it (the end of the cell's run in the items); returns the total. */
function runningSum(start: Int32Array): number {
  let s = 0;
  for (let c = 0; c < start.length; c++) {
    s += num(start, c);
    start[c] = s;
  }
  return s;
}

/** The first and last cell along each axis (i0, i1, j0, j1, k0, k1) that the box of triangle `t` touches, kept inside the grid. */
function cellSpan(g: Grid, { pos, tris }: Soup, t: number): [number, number, number, number, number, number] {
  const a = 3 * num(tris, 3 * t),
    b = 3 * num(tris, 3 * t + 1),
    c = 3 * num(tris, 3 * t + 2);
  const span = (axis: 0 | 1 | 2, origin: number, n: number): [number, number] => {
    const p = num(pos, a + axis),
      q = num(pos, b + axis),
      r = num(pos, c + axis);
    return [
      Math.max(0, Math.floor((Math.min(p, q, r) - origin) * g.inv)),
      Math.min(n - 1, Math.floor((Math.max(p, q, r) - origin) * g.inv)),
    ];
  };
  return [...span(0, g.x0, g.nx), ...span(1, g.y0, g.ny), ...span(2, g.z0, g.nz)];
}

/** Calls `visit` for each triangle in order, once for every cell inside the grid that the triangle's box touches. */
function cellsOf(g: Grid, soup: Soup, visit: (cell: number, t: number) => void): void {
  for (let t = 0; t < soup.tris.length / 3; t++) {
    const [i0, i1, j0, j1, k0, k1] = cellSpan(g, soup, t);
    for (let k = k0; k <= k1; k++) {
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          visit(i + g.nx * (j + g.ny * k), t);
        }
      }
    }
  }
}

/** The grid over the box [x0, y0, z0, x1, y1, z1]: a triangle that reaches out of it is kept only in its cells inside, one wholly out not at all. */
export function triangleGrid(soup: Soup, cell: number, box: Box): Grid {
  const [x0, y0, z0, x1, y1, z1] = box;
  const inv = 1 / cell,
    nx = Math.floor((x1 - x0) * inv) + 1,
    ny = Math.floor((y1 - y0) * inv) + 1,
    nz = Math.floor((z1 - z0) * inv) + 1;
  const g: Grid = { x0, y0, z0, inv, nx, ny, nz, start: new Int32Array(nx * ny * nz + 1), items: new Int32Array(0) };
  // each triangle goes in every cell its box touches: count, then place
  const { start } = g;
  cellsOf(g, soup, (q) => {
    start[q] = num(start, q) + 1;
  });
  g.items = new Int32Array(runningSum(start));
  cellsOf(g, soup, (q, t) => {
    const slot = num(start, q) - 1;
    start[q] = slot;
    g.items[slot] = t;
  });
  return g;
}

/** Each triangle's first corner and its two edges from there, nine values a triangle: a ray asks them far more often than they change. */
export function triangleEdges({ pos, tris }: Soup): Float64Array {
  const out = new Float64Array(3 * tris.length);
  for (let i = 0; i < tris.length; i += 3) {
    const a = 3 * num(tris, i),
      b = 3 * num(tris, i + 1),
      c = 3 * num(tris, i + 2),
      k = 3 * i;
    for (let axis = 0; axis < 3; axis++) {
      const first = num(pos, a + axis);
      out[k + axis] = first;
      out[k + 3 + axis] = num(pos, b + axis) - first;
      out[k + 6 + axis] = num(pos, c + axis) - first;
    }
  }
  return out;
}

/** Where the ray meets triangle `t` (`triangleEdges`; its distance), or Infinity. */
function hitTriangle(tri: Float64Array, t: number, { ox, oy, oz, dx, dy, dz }: Ray): number {
  const k = 9 * t,
    e1x = num(tri, k + 3),
    e1y = num(tri, k + 4),
    e1z = num(tri, k + 5),
    e2x = num(tri, k + 6),
    e2y = num(tri, k + 7),
    e2z = num(tri, k + 8);
  const px = dy * e2z - dz * e2y,
    py = dz * e2x - dx * e2z,
    pz = dx * e2y - dy * e2x,
    det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-9) {
    return Infinity;
  }
  const f = 1 / det,
    sx = ox - num(tri, k),
    sy = oy - num(tri, k + 1),
    sz = oz - num(tri, k + 2),
    u = f * (sx * px + sy * py + sz * pz);
  if (u < 0 || u > 1) {
    return Infinity;
  }
  const qx = sy * e1z - sz * e1y,
    qy = sz * e1x - sx * e1z,
    qz = sx * e1y - sy * e1x,
    v = f * (dx * qx + dy * qy + dz * qz);
  if (v < 0 || u + v > 1) {
    return Infinity;
  }
  const h = f * (e2x * qx + e2y * qy + e2z * qz);
  return h > 0 ? h : Infinity;
}

/** The walk along one axis of the grid: the cell, the way it steps, and the distance along the ray to the next cell and between cells. */
interface Axis {
  c: number;
  s: 1 | -1;
  t: number;
  dt: number;
  n: number;
}

function axisWalk(o: number, d: number, side: { origin: number; n: number; inv: number }): Axis {
  const cell = 1 / side.inv,
    c = Math.floor((o - side.origin) * side.inv),
    s = d > 0 ? 1 : -1;
  return {
    c,
    s,
    t: d === 0 ? Infinity : (side.origin + (c + (s > 0 ? 1 : 0)) * cell - o) / d,
    dt: d === 0 ? Infinity : cell / Math.abs(d),
    n: side.n,
  };
}

const inside = (a: Axis): boolean => a.c >= 0 && a.c < a.n;
/** Outside the grid and heading farther out: the ray never comes back. */
const gone = (a: Axis): boolean => (a.c < 0 && a.s < 0) || (a.c >= a.n && a.s > 0);

/** Steps into the next cell along the ray; returns how far along the ray that cell starts. */
function step(x: Axis, y: Axis, z: Axis): number {
  let a = z;
  if (x.t <= y.t && x.t <= z.t) {
    a = x;
  } else if (y.t <= z.t) {
    a = y;
  }
  const at = a.t;
  a.t += a.dt;
  a.c += a.s;
  return at;
}

/** The nearest of `hit` and the hits on the triangles of cell `c`. */
function hitCell(cast: Cast, c: number, hit: number): number {
  const { grid, seen, mine, id, point } = cast;
  let best = hit;
  for (let s = num(grid.start, c), end = num(grid.start, c + 1); s < end; s++) {
    const t = num(grid.items, s);
    if (seen[t] === id || mine[t] === point) {
      continue;
    }
    seen[t] = id;
    const h = hitTriangle(cast.tri, t, cast.ray);
    if (h >= cast.skin) {
      best = Math.min(best, h);
    }
  }
  return best;
}

/** Walks the grid's cells along the ray (3D DDA) up to the nearer of `hit` and `reach`; returns the nearest hit. */
export function walkGrid(cast: Cast, reach: number, hit: number): number {
  const { grid: g, ray } = cast,
    far = Math.min(hit, reach);
  const x = axisWalk(ray.ox, ray.dx, { origin: g.x0, n: g.nx, inv: g.inv }),
    y = axisWalk(ray.oy, ray.dy, { origin: g.y0, n: g.ny, inv: g.inv }),
    z = axisWalk(ray.oz, ray.dz, { origin: g.z0, n: g.nz, inv: g.inv });
  let best = hit;
  for (let at = 0; at < far && best > at;) {
    if (inside(x) && inside(y) && inside(z)) {
      best = hitCell(cast, x.c + g.nx * (y.c + g.ny * z.c), best);
    } else if (gone(x) || gone(y) || gone(z)) {
      break;
    }
    at = step(x, y, z);
  }
  return best;
}
