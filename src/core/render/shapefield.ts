import type { Rect } from './camera';
import { SHAPE_PAD } from './shapebase';

// The signed distance field of a silhouette read from pixels (behind `fieldShape` in `shape.ts`).

/** A grid of square cells: `cell` is the world size of one. */
interface Grid {
  cols: number;
  rows: number;
  cell: number;
}

/** A silhouette on a grid: `f` is the signed distance from each cell centre to the silhouette's edge in world units (negative inside). */
export interface Field extends Grid {
  x: number;
  y: number;
  f: Float32Array;
  /** the mean depth of the inside cells */ depth: number;
}

/** One alpha byte per pixel (row by row, `w` by `h`) covering the world rectangle `frame`, `cell` world units a pixel; the silhouette is where alpha is above `level`. */
interface Coverage {
  alpha: Uint8Array;
  w: number;
  h: number;
  frame: Rect;
  cell: number;
  level: number;
}

/** The alpha of each cell and whether it is inside the silhouette (1) or not (0). */
interface Cells {
  a: Uint8Array;
  inside: Uint8Array;
}

/** The value of cell `i` (the callers stay inside the grid). */
export const cellAt = (a: ArrayLike<number>, i: number): number => a[i] ?? 0;

/** Chamfer sweeps (axis steps cost 1 cell, diagonals 1.414: good to a few percent) that only write into the cells `open` allows. */
function sweep(d: Float32Array, open: Uint8Array, { cols, rows, cell }: Grid) {
  const D = Math.SQRT2 * cell;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (open[i] !== 1) {
        continue;
      }
      let v = cellAt(d, i);
      if (x > 0) {
        v = Math.min(v, cellAt(d, i - 1) + cell);
      }
      if (y > 0) {
        v = Math.min(v, cellAt(d, i - cols) + cell);
        if (x > 0) {
          v = Math.min(v, cellAt(d, i - cols - 1) + D);
        }
        if (x < cols - 1) {
          v = Math.min(v, cellAt(d, i - cols + 1) + D);
        }
      }
      d[i] = v;
    }
  }
  for (let y = rows - 1; y >= 0; y--) {
    for (let x = cols - 1; x >= 0; x--) {
      const i = y * cols + x;
      if (open[i] !== 1) {
        continue;
      }
      let v = cellAt(d, i);
      if (x < cols - 1) {
        v = Math.min(v, cellAt(d, i + 1) + cell);
      }
      if (y < rows - 1) {
        v = Math.min(v, cellAt(d, i + cols) + cell);
        if (x < cols - 1) {
          v = Math.min(v, cellAt(d, i + cols + 1) + D);
        }
        if (x > 0) {
          v = Math.min(v, cellAt(d, i + cols - 1) + D);
        }
      }
      d[i] = v;
    }
  }
}

/** The seed distance of an edge cell with coverage `v` (0..255): the part of the cell outside the level `T`. */
function edgeSeed(v: number, T: number, cell: number): number {
  if (v === 0) {
    return 0.5 * cell;
  }
  if (v === 255) {
    return -0.5 * cell;
  }
  return Math.max(-0.75 * cell, Math.min(0.75 * cell, (T - v / 255) * cell));
}

/** The alpha on the grid: `pad` empty cells round the image. */
function padAlpha({ alpha, w, h }: Coverage, pad: number, { cols, rows }: Grid): Uint8Array {
  const a = new Uint8Array(cols * rows);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      a[(y + pad) * cols + x + pad] = cellAt(alpha, y * w + x);
    }
  }
  return a;
}

/** Whether cell `i` has a 4-neighbour on the other side of the edge that places it: for a clear or solid cell only a hard edge counts (the neighbour is clear or solid too). */
function onEdge({ a, inside }: Cells, { cols, rows }: Grid, i: number): boolean {
  const x = i % cols,
    y = Math.floor(i / cols),
    c = inside[i],
    full = a[i] === 0 || a[i] === 255;
  const across = (j: number) => inside[j] !== c && (!full || a[j] === 0 || a[j] === 255);
  return (
    (x > 0 && across(i - 1)) ||
    (x < cols - 1 && across(i + 1)) ||
    (y > 0 && across(i - cols)) ||
    (y < rows - 1 && across(i + cols))
  );
}

/**
 * The edge cells' own distances (NaN elsewhere): a partly covered cell with a 4-neighbour on the other side of the edge is placed from its own alpha (it says where in
 * it the edge runs); a clear or solid cell is an edge cell only where the edge between it and its neighbour is hard, half a cell off; otherwise it is reached from the
 * partly covered cell beside it.
 */
function edgeSeeds(cells: Cells, grid: Grid, T: number): Float32Array {
  const seed = new Float32Array(cells.a.length).fill(Number.NaN);
  for (let i = 0; i < seed.length; i++) {
    if (onEdge(cells, grid, i)) {
      seed[i] = edgeSeed(cellAt(cells.a, i), T, grid.cell);
    }
  }
  return seed;
}

/** The distances reached from the edge cells: the outside spreads over the outside, the inside over the inside; the edge cells are the sources. */
function spread(seed: Float32Array, inside: Uint8Array, grid: Grid) {
  const n = seed.length,
    INF = 1e9;
  const dOut = new Float32Array(n).fill(INF),
    dIn = new Float32Array(n).fill(INF),
    openOut = new Uint8Array(n),
    openIn = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const s = cellAt(seed, i),
      seeded = !Number.isNaN(s);
    if (seeded) {
      dOut[i] = s;
      dIn[i] = -s;
    }
    openOut[i] = inside[i] === 0 && !seeded ? 1 : 0;
    openIn[i] = inside[i] === 1 && !seeded ? 1 : 0;
  }
  sweep(dOut, openOut, grid);
  sweep(dIn, openIn, grid);
  return { dOut, dIn };
}

/** Each edge cell keeps its own distance, every other takes the swept one (negative inside); `depth` is the mean depth of the inside cells. */
function signed(seed: Float32Array, inside: Uint8Array, { dOut, dIn }: ReturnType<typeof spread>) {
  const f = new Float32Array(seed.length);
  let sum = 0,
    count = 0;
  for (let i = 0; i < f.length; i++) {
    const s = cellAt(seed, i);
    const swept = inside[i] === 1 ? -cellAt(dIn, i) : cellAt(dOut, i);
    f[i] = Number.isNaN(s) ? swept : s;
    const v = cellAt(f, i);
    if (v < 0) {
      sum -= v;
      count++;
    }
  }
  return { f, depth: count > 0 ? sum / count : 0 };
}

/**
 * The signed distance to the silhouette of every cell. The cells on the edge are placed from their own alpha (an anti-aliased pixel says where in it the edge runs: a
 * sixth of a cell, not a whole one), and the rest of the grid is reached from them by chamfer sweeps, one for the outside and one for the inside (neither crosses the
 * silhouette). The grid is padded by `SHAPE_PAD` all round, so the distance stays right out to the largest margin anyone asks for.
 */
export function buildField(image: Coverage): Field {
  const { w, h, frame, cell, level } = image;
  const P = Math.ceil(SHAPE_PAD / cell),
    grid = { cols: w + 2 * P, rows: h + 2 * P, cell };
  const a = padAlpha(image, P, grid);
  const inside = a.map((v) => (v > level ? 1 : 0));
  const seed = edgeSeeds({ a, inside }, grid, level / 255);
  const { f, depth } = signed(seed, inside, spread(seed, inside, grid));
  return { x: frame.x - P * cell, y: frame.y - P * cell, ...grid, f, depth };
}

/** The field at a world point, bilinear between cell centres; outside the grid it is the nearest cell plus the way out. */
export function sample(F: Field, x: number, y: number): number {
  const gx = (x - F.x) / F.cell - 0.5,
    gy = (y - F.y) / F.cell - 0.5;
  const cx = Math.min(F.cols - 1, Math.max(0, gx)),
    cy = Math.min(F.rows - 1, Math.max(0, gy));
  const x0 = Math.min(F.cols - 2, Math.floor(cx)),
    y0 = Math.min(F.rows - 2, Math.floor(cy)),
    tx = cx - x0,
    ty = cy - y0;
  const i = y0 * F.cols + x0,
    { f } = F;
  const top = cellAt(f, i) * (1 - tx) + cellAt(f, i + 1) * tx,
    bottom = cellAt(f, i + F.cols) * (1 - tx) + cellAt(f, i + F.cols + 1) * tx;
  const out = Math.hypot(gx - cx, gy - cy) * F.cell;
  return top * (1 - ty) + bottom * ty + out;
}
