// The air's grid (docs/render/air.md): the case's inside cut into small boxes. Each cell says how well air passes it along x, y and z (0 wall, 1 open).
// Two neighbours share a face; its conductance follows from the two cells (a harmonic mean), so a thin plate blocks its normal and lets air slide along
// its face. The grid is built once for a machine (the case and the parts do not move), then the solver (solve.ts) and the particles (particles.ts) read it.
// Pure TS: no DOM, no Three. World units as the machine's root (x east, y up, z toward the glass).

export type V3 = [number, number, number];

/** A box in the air's way. `k`: the share of air that passes along each axis (0 a wall, 1 free). `part`: the heat exchanger it belongs to, if any. */
export interface AirBox {
  id: string;
  min: V3;
  max: V3;
  k: V3;
  part?: string;
}

/** The cells a shape covers on a plane, with the area on each (units squared). */
export interface Footprint {
  cells: number[];
  area: number[];
}

/** A shape on a plane: a disc of radius `r`, or a rectangle of half sides `hw` (the first in-plane axis) and `hh`. */
export type Shape = { r: number } | { hw: number; hh: number };

/** Cells in a grid, about: the finer the better the field, the dearer the solve. */
const GRID_CELLS = 14_000;
/** The share of a cell's open area below which the cell counts as a wall. */
const SOLID = 0.02;

/** The cells of a grid over `min`..`max`: how many along each axis and how big (the grid and a plan that snaps walls to its cells agree on them). */
export function gridShape(min: V3, max: V3, cells = GRID_CELLS): { n: V3; h: V3 } {
  const size: V3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
    edge = Math.cbrt((size[0] * size[1] * size[2]) / cells);
  const n: V3 = [
    Math.max(2, Math.round(size[0] / edge)),
    Math.max(2, Math.round(size[1] / edge)),
    Math.max(2, Math.round(size[2] / edge)),
  ];
  return { n, h: [size[0] / n[0], size[1] / n[1], size[2] / n[2]] };
}

/** The two in-plane axes of a plane across `axis`. */
export function planeAxes(axis: 0 | 1 | 2): readonly [number, number] {
  if (axis === 0) {
    return [1, 2];
  }
  return axis === 1 ? [0, 2] : [0, 1];
}

/** The axis a wall `0..5` (-x, +x, -y, +y, -z, +z) crosses. */
export function wallAxis(wall: number): 0 | 1 | 2 {
  const axis = wall >> 1;
  if (axis === 0 || axis === 1) {
    return axis;
  }
  return 2;
}

function scaleAt(values: Float32Array | Float64Array, i: number, by: number): void {
  values[i] = (values[i] ?? 0) * by;
}

/** Series share of a slab of share `f` (of the cell along the flow) and openness `k`: 1 free, 0 a wall. */
const series = (k: number, f: number): number => (f <= 0 ? 1 : k / (k * (1 - f) + f));

export class AirGrid {
  readonly n: V3;
  /** Cell size along each axis. */
  readonly h: V3;
  readonly min: V3;
  readonly max: V3;
  readonly cells: number;
  /** Open share of each cell along each axis. */
  readonly open: [Float32Array, Float32Array, Float32Array];
  /** Conductance of each cell's face toward +axis (0 at the domain's wall and at a wall cell). */
  readonly face: [Float64Array, Float64Array, Float64Array];
  /** Conductance of each cell to the outside (an opening in the case's wall). */
  readonly ground: Float64Array;
  /** The boxes of each cell, as a list (`boxStart[c]` to `boxStart[c + 1]` in `boxList`, indices of `boxes`). */
  readonly boxStart: Int32Array;
  readonly boxList: Int32Array;

  readonly boxes: readonly AirBox[];

  constructor(
    min: V3,
    max: V3,
    { boxes, cells = GRID_CELLS }: { boxes: readonly AirBox[]; cells?: number | undefined },
  ) {
    this.boxes = boxes;
    this.min = min;
    this.max = max;
    const shape = gridShape(min, max, cells);
    this.n = shape.n;
    this.h = shape.h;
    this.cells = this.n[0] * this.n[1] * this.n[2];
    const N = this.cells;
    this.open = [new Float32Array(N).fill(1), new Float32Array(N).fill(1), new Float32Array(N).fill(1)];
    this.face = [new Float64Array(N), new Float64Array(N), new Float64Array(N)];
    this.ground = new Float64Array(N);
    this.boxStart = new Int32Array(N + 1);
    this.boxList = this.fill();
    this.link();
  }

  index(i: number, j: number, k: number): number {
    return i + this.n[0] * (j + this.n[1] * k);
  }

  /** The cell holding a point, or -1 outside the grid. */
  cellAt(x: number, y: number, z: number): number {
    const i = Math.floor((x - this.min[0]) / this.h[0]),
      j = Math.floor((y - this.min[1]) / this.h[1]),
      k = Math.floor((z - this.min[2]) / this.h[2]);
    if (i < 0 || j < 0 || k < 0 || i >= this.n[0] || j >= this.n[1] || k >= this.n[2]) {
      return -1;
    }
    return this.index(i, j, k);
  }

  /** The centre of a cell. */
  centre(c: number, out: V3 = [0, 0, 0]): V3 {
    const [nx, ny] = this.n,
      i = c % nx,
      j = Math.floor(c / nx) % ny,
      k = Math.floor(c / (nx * ny));
    out[0] = this.min[0] + (i + 0.5) * this.h[0];
    out[1] = this.min[1] + (j + 0.5) * this.h[1];
    out[2] = this.min[2] + (k + 0.5) * this.h[2];
    return out;
  }

  /** Is a cell all wall (no air passes it in any direction)? */
  solid(c: number): boolean {
    const { open } = this;
    return (open[0][c] ?? 0) < SOLID && (open[1][c] ?? 0) < SOLID && (open[2][c] ?? 0) < SOLID;
  }

  /** The cell range a box touches along an axis, as [first, last] (empty when first > last). */
  private span(a: number, lo: number, hi: number): [number, number] {
    const m = this.min[a] ?? 0,
      h = this.h[a] ?? 0;
    return [Math.max(0, Math.floor((lo - m) / h)), Math.min((this.n[a] ?? 0) - 1, Math.ceil((hi - m) / h) - 1)];
  }

  /** The length of a box inside the `i`th row of cells along an axis (not above 0: it does not reach it). */
  private overlap(a: 0 | 1 | 2, i: number, b: AirBox): number {
    const from = this.min[a],
      h = this.h[a];
    return Math.min(b.max[a], from + (i + 1) * h) - Math.max(b.min[a], from + i * h);
  }

  /** Close the cells one box covers, and give them. */
  private cut(b: AirBox): number[] {
    const [nx, ny] = this.n,
      [i0, i1] = this.span(0, b.min[0], b.max[0]),
      [j0, j1] = this.span(1, b.min[1], b.max[1]),
      [k0, k1] = this.span(2, b.min[2], b.max[2]),
      cells: number[] = [];
    for (let k = k0; k <= k1; k++) {
      const fz = this.overlap(2, k, b);
      for (let j = j0; j <= j1; j++) {
        const fy = this.overlap(1, j, b);
        for (let i = i0; i <= i1; i++) {
          const fx = this.overlap(0, i, b);
          if (fx > 0 && fy > 0 && fz > 0) {
            const c = i + nx * (j + ny * k);
            this.shut(c, b, [fx / this.h[0], fy / this.h[1], fz / this.h[2]]);
            cells.push(c);
          }
        }
      }
    }
    return cells;
  }

  /** Take from a cell's open shares what a box covers of it (`s`: the share of the cell it fills along each axis). */
  private shut(c: number, b: AirBox, [sx, sy, sz]: V3): void {
    // along an axis the covered columns are in parallel with the free ones, and a slab in a column is in series with the rest of it
    scaleAt(this.open[0], c, 1 - sy * sz * (1 - series(b.k[0], sx)));
    scaleAt(this.open[1], c, 1 - sx * sz * (1 - series(b.k[1], sy)));
    scaleAt(this.open[2], c, 1 - sx * sy * (1 - series(b.k[2], sz)));
  }

  /** Cut the boxes into the cells: the open share of each, and each cell's list of boxes. */
  private fill(): Int32Array {
    const N = this.cells,
      counts = new Int32Array(N + 1);
    const lists: [number, number][] = [];
    for (const [bi, b] of this.boxes.entries()) {
      for (const c of this.cut(b)) {
        lists.push([c, bi]);
        counts[c + 1] = (counts[c + 1] ?? 0) + 1;
      }
    }
    for (let c = 0; c < N; c++) {
      this.boxStart[c + 1] = (this.boxStart[c] ?? 0) + (counts[c + 1] ?? 0);
    }
    const out = new Int32Array(lists.length),
      at = this.boxStart.slice(0, N);
    for (const [c, bi] of lists) {
      const slot = at[c] ?? 0;
      out[slot] = bi;
      at[c] = slot + 1;
    }
    return out;
  }

  /** The face conductances from the open shares: between two cells the harmonic mean, scaled by the face's area over the cells' distance. */
  private link(): void {
    const [nx, ny] = this.n,
      [hx, hy, hz] = this.h;
    this.linkAxis(0, (hy * hz) / hx, 1);
    this.linkAxis(1, (hx * hz) / hy, nx);
    this.linkAxis(2, (hx * hy) / hz, nx * ny);
  }

  /** The faces toward +`a`: `step` is the index distance to the neighbour, `scale` the face's area over the cells' distance. */
  private linkAxis(a: 0 | 1 | 2, scale: number, step: number): void {
    const open = this.open[a],
      face = this.face[a],
      n = this.n[a];
    for (let c = 0; c < this.cells; c++) {
      if (Math.floor(c / step) % n >= n - 1) {
        continue;
      }
      const p = open[c] ?? 0,
        q = open[c + step] ?? 0;
      face[c] = p + q > 1e-6 ? (scale * (2 * p * q)) / (p + q) : 0;
    }
  }

  /**
   * The cells a shape covers on the plane across `axis` through `at`, moved `shape.shift` along the axis (to take the layer of cells next to a wall or a fan).
   * Each cell has the area of the shape inside it (sampled), so a fan's flow spreads over its cells by their share.
   */
  footprint(at: V3, axis: 0 | 1 | 2, shape: Shape & { shift?: number }): Footprint {
    const [u, v] = planeAxes(axis),
      hu = 'r' in shape ? shape.r : shape.hw,
      hv = 'r' in shape ? shape.r : shape.hh;
    const s = Math.min(this.h[u] ?? 0, this.h[v] ?? 0) / 3,
      nu = Math.max(1, Math.round((2 * hu) / s)),
      nv = Math.max(1, Math.round((2 * hv) / s)),
      du = (2 * hu) / nu,
      dv = (2 * hv) / nv;
    const acc = new Map<number, number>(),
      p: V3 = [0, 0, 0];
    p[axis] = at[axis] + (shape.shift ?? 0);
    for (let a = 0; a < nu; a++) {
      for (let b = 0; b < nv; b++) {
        const x = -hu + (a + 0.5) * du,
          y = -hv + (b + 0.5) * dv;
        if ('r' in shape && x * x + y * y > shape.r * shape.r) {
          continue;
        }
        p[u] = (at[u] ?? 0) + x;
        p[v] = (at[v] ?? 0) + y;
        const c = this.cellAt(
          Math.min(this.max[0] - 1e-6, Math.max(this.min[0] + 1e-6, p[0])),
          Math.min(this.max[1] - 1e-6, Math.max(this.min[1] + 1e-6, p[1])),
          Math.min(this.max[2] - 1e-6, Math.max(this.min[2] + 1e-6, p[2])),
        );
        if (c >= 0) {
          acc.set(c, (acc.get(c) ?? 0) + du * dv);
        }
      }
    }
    if (acc.size === 0) {
      p[u] = at[u] ?? 0;
      p[v] = at[v] ?? 0;
      const c = this.cellAt(p[0], p[1], p[2]);
      if (c >= 0) {
        acc.set(c, 4 * hu * hv);
      }
    }
    return { cells: [...acc.keys()], area: [...acc.values()] };
  }

  /**
   * An opening in the case's wall (a grille, a slot): air goes through to the room. `wall` 0..5 is -x, +x, -y, +y, -z, +z; `centre` is where on that wall
   * (the other two axes count); `hole.open` is the share of the area that passes air. The cells next to the wall get their conductance by their area on it.
   */
  vent(wall: number, centre: V3, hole: Shape & { open: number }): void {
    const axis = wallAxis(wall),
      hi = (wall & 1) === 1,
      half = this.h[axis] / 2,
      at: V3 = [centre[0], centre[1], centre[2]];
    at[axis] = hi ? this.max[axis] : this.min[axis];
    const f = this.footprint(at, axis, { ...hole, shift: hi ? -half : half });
    for (const [n, c] of f.cells.entries()) {
      this.ground[c] = (this.ground[c] ?? 0) + (hole.open * (f.area[n] ?? 0)) / half;
    }
  }
}
