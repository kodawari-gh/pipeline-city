// Self-collision of the cloth (`solver.ts`): points that are not neighbours keep apart, found through a grid, so folded layers do not pass
// through each other. Pure maths.
import { num as sharedNum } from './num';
import type { ClothMesh } from './pattern';

/** A local binding of `num`: the bake's module runner reads an import through a getter, slow in this hot loop. */
const num = sharedNum;

/** How much of their difference in motion two touching layers give up each step. */
const SELF_FRICTION = 0.6;
const NONE = new Int32Array(0);

/** The grid of one pass: cells `1 / inv` wide over the cloth's box. */
interface Grid {
  x0: number;
  y0: number;
  z0: number;
  inv: number;
  nx: number;
  ny: number;
  nz: number;
}

/** One pass: the cloth now (`p`) and a step ago (`q`), how far apart its points keep, and the grid they are sorted into. */
interface Pass {
  p: Float64Array;
  q: Float64Array;
  r: number;
  grid: Grid;
}

/** For each welded point, the welded points it never pushes off (itself and two rings of neighbours), sorted. */
function twoRings({ n, weld, edges }: ClothMesh): Int32Array[] {
  const adj: Set<number>[] = [];
  for (let i = 0; i < n; i++) {
    adj[num(weld, i)] ??= new Set([num(weld, i)]);
  }
  for (let e = 0; e < edges.length; e += 2) {
    const a = num(weld, num(edges, e)),
      b = num(weld, num(edges, e + 1));
    adj[a]?.add(b);
    adj[b]?.add(a);
  }
  const near: Int32Array[] = [];
  for (let r = 0; r < n; r++) {
    const first = adj[r];
    if (first) {
      near[r] = ringRound(adj, first);
    }
  }
  return near;
}

/** The points one side from those in `first`, sorted. */
function ringRound(adj: Set<number>[], first: Set<number>): Int32Array {
  const ring = new Set<number>();
  for (const a of first) {
    for (const b of adj[a] ?? []) {
      ring.add(b);
    }
  }
  return Int32Array.from(ring).toSorted();
}

/** The cell along one axis. */
const along = (v: number, origin: number, inv: number): number => Math.floor((v - origin) * inv);

/** The grid of cells `r` wide over the points' box, or null: a cloth thrown metres wide has blown up, and gets none. */
function gridOver(p: Float64Array, n: number, r: number): Grid | null {
  const lo: [number, number, number] = [Infinity, Infinity, Infinity],
    hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < 3 * n; k++) {
    lo[k % 3] = Math.min(num(lo, k % 3), num(p, k));
    hi[k % 3] = Math.max(num(hi, k % 3), num(p, k));
  }
  const inv = 1 / r,
    [x0, y0, z0] = lo,
    nx = along(hi[0], x0, inv) + 1,
    ny = along(hi[1], y0, inv) + 1,
    nz = along(hi[2], z0, inv) + 1;
  // (a NaN count fails the test too)
  return nx * ny * nz < 3e7 ? { x0, y0, z0, inv, nx, ny, nz } : null;
}

/** Is `x` in the sorted list. */
function has(list: Int32Array, x: number): boolean {
  let lo = 0,
    hi = list.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1,
      y = num(list, mid);
    if (y === x) {
      return true;
    }
    if (y < x) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return false;
}

/** The squared distance between the points at `a` and `b` (three times their index). */
function distance2(p: Float64Array, a: number, b: number): number {
  const ex = num(p, b) - num(p, a),
    ey = num(p, b + 1) - num(p, a + 1),
    ez = num(p, b + 2) - num(p, a + 2);
  return ex * ex + ey * ey + ez * ez;
}

/** Friction between two layers: both points move this step more nearly by their average, so a stack does not shiver. */
function rub({ p, q }: Pass, a: number, b: number): void {
  for (let c = 0; c < 3; c++) {
    const da = num(p, a + c) - num(q, a + c),
      db = num(p, b + c) - num(q, b + c),
      mid = (da + db) / 2;
    p[a + c] = num(p, a + c) + (mid - da) * SELF_FRICTION;
    p[b + c] = num(p, b + c) + (mid - db) * SELF_FRICTION;
  }
}

/** Pushes the points at `a` and `b`, nearer than `r`, off to `r` apart, half the way each. */
function pushApart(pass: Pass, a: number, b: number): void {
  const { p, r } = pass,
    ex = num(p, b) - num(p, a),
    ey = num(p, b + 1) - num(p, a + 1),
    ez = num(p, b + 2) - num(p, a + 2);
  const d = Math.sqrt(distance2(p, a, b)),
    k = (0.5 * (r - d)) / d;
  p[a] = num(p, a) - ex * k;
  p[a + 1] = num(p, a + 1) - ey * k;
  p[a + 2] = num(p, a + 2) - ez * k;
  p[b] = num(p, b) + ex * k;
  p[b + 1] = num(p, b + 1) + ey * k;
  p[b + 2] = num(p, b + 2) + ez * k;
  rub(pass, a, b);
}

export class SelfCollision {
  private readonly near: Int32Array[];
  /** The grid's cells: each cell's first entry in `cellPts` (counting sort), the points by cell. */
  private cellStart = new Int32Array(1);
  private readonly cellPts: Int32Array;
  private readonly cellOf: Int32Array;

  constructor(private readonly mesh: ClothMesh) {
    this.near = twoRings(mesh);
    this.cellPts = new Int32Array(mesh.n);
    this.cellOf = new Int32Array(mesh.n);
  }

  /** Points that are not neighbours push each other off to `r` apart. `p` is the cloth now, `q` where it was a step ago. */
  pass(p: Float64Array, q: Float64Array, r: number): void {
    const grid = gridOver(p, this.mesh.n, r);
    if (!grid) {
      return;
    }
    this.sort(p, grid);
    for (let i = 0; i < this.mesh.n; i++) {
      this.around({ p, q, r, grid }, i);
    }
  }

  /** Sorts the points into the grid's cells. */
  private sort(p: Float64Array, g: Grid): void {
    const { n } = this.mesh,
      cells = g.nx * g.ny * g.nz;
    if (this.cellStart.length < cells + 1) {
      this.cellStart = new Int32Array(cells + 1);
    }
    const { cellStart, cellOf, cellPts } = this;
    cellStart.fill(0, 0, cells + 1);
    for (let i = 0; i < n; i++) {
      const c =
        along(num(p, 3 * i), g.x0, g.inv) +
        g.nx * (along(num(p, 3 * i + 1), g.y0, g.inv) + g.ny * along(num(p, 3 * i + 2), g.z0, g.inv));
      cellOf[i] = c;
      cellStart[c] = num(cellStart, c) + 1;
    }
    for (let c = 0, s = 0; c <= cells; c++) {
      s += num(cellStart, c);
      cellStart[c] = s;
    }
    for (let i = 0; i < n; i++) {
      const c = num(cellOf, i),
        slot = num(cellStart, c) - 1;
      cellStart[c] = slot;
      cellPts[slot] = i;
    }
  }

  /** Pushes point `i` off the points after it in the cells round its own. */
  private around(pass: Pass, i: number): void {
    const { p, r, grid: g } = pass,
      { cellStart, cellPts } = this,
      { weld } = this.mesh;
    const a = 3 * i,
      cx = along(num(p, a), g.x0, g.inv),
      cy = along(num(p, a + 1), g.y0, g.inv),
      cz = along(num(p, a + 2), g.z0, g.inv),
      skip = this.near[num(weld, i)] ?? NONE,
      r2 = r * r;
    for (let dz = cz > 0 ? -1 : 0; dz <= (cz < g.nz - 1 ? 1 : 0); dz++) {
      for (let dy = cy > 0 ? -1 : 0; dy <= (cy < g.ny - 1 ? 1 : 0); dy++) {
        const row = g.nx * (cy + dy + g.ny * (cz + dz));
        const s0 = num(cellStart, row + Math.max(0, cx - 1)),
          s1 = num(cellStart, row + Math.min(g.nx - 1, cx + 1) + 1);
        for (let s = s0; s < s1; s++) {
          const j = num(cellPts, s),
            d2 = j > i ? distance2(p, a, 3 * j) : Infinity;
          if (!(d2 >= r2 || d2 < 1e-12 || has(skip, num(weld, j)))) {
            pushApart(pass, a, 3 * j);
          }
        }
      }
    }
  }
}
