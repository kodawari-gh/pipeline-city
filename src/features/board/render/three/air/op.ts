// The matrix of the air's potential flow (`solve.ts`), applied without ever building it.
import type { AirGrid } from './grid';
import { elem } from './elem';

const EPS = 1e-9;

/** A fan's part in the matrix: its cells, each one's share, and how much its flow falls against pressure. */
export interface Stiff {
  cells: readonly number[];
  w: readonly number[];
  kf: number;
}

/** The grid's own diagonal: each cell's conductance to its neighbours and to the room. */
function gridDiag(g: AirGrid): Float64Array {
  const [nx, ny, nz] = g.n,
    [fx, fy, fz] = g.face,
    sheet = nx * ny;
  const diag = new Float64Array(g.cells),
    tiny = (EPS * (g.h[1] * g.h[2])) / g.h[0];
  for (let k = 0, c = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, c++) {
        let s = elem(g.ground, c) + tiny + elem(fx, c) + elem(fy, c) + elem(fz, c);
        if (i > 0) {
          s += elem(fx, c - 1);
        }
        if (j > 0) {
          s += elem(fy, c - nx);
        }
        if (k > 0) {
          s += elem(fz, c - sheet);
        }
        diag[c] = s;
      }
    }
  }
  return diag;
}

/** A wall fan is a rank one term: kf (w . x) w over its cells. Its diagonal part is already in the diagonal: leave that out and add the rest. */
function addWallFan(f: Stiff, x: Float64Array, y: Float64Array): void {
  let dot = 0;
  for (const [n, c] of f.cells.entries()) {
    dot += elem(f.w, n) * elem(x, c);
  }
  for (const [n, c] of f.cells.entries()) {
    const w = elem(f.w, n);
    y[c] = elem(y, c) + f.kf * w * (dot - w * elem(x, c));
  }
}

/** The operator of the grid with the fans' stiffness, and a preconditioner: the matrix is never built. */
export class Op {
  readonly diag: Float64Array;

  constructor(
    private readonly g: AirGrid,
    private readonly fans: readonly Stiff[],
  ) {
    this.diag = gridDiag(g);
    for (const f of fans) {
      for (const [n, c] of f.cells.entries()) {
        const w = elem(f.w, n);
        this.diag[c] = elem(this.diag, c) + f.kf * w * w;
      }
    }
  }

  /** y = A x. */
  apply(x: Float64Array, y: Float64Array): void {
    const [nx, ny, nz] = this.g.n,
      [fx, fy, fz] = this.g.face,
      { diag } = this,
      sheet = nx * ny;
    for (let k = 0, c = 0; k < nz; k++) {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++, c++) {
          let s = elem(diag, c) * elem(x, c);
          // (a face toward +axis has no conductance at the wall, so no neighbour is read out of range)
          if (i < nx - 1) {
            s -= elem(fx, c) * elem(x, c + 1);
          }
          if (j < ny - 1) {
            s -= elem(fy, c) * elem(x, c + nx);
          }
          if (k < nz - 1) {
            s -= elem(fz, c) * elem(x, c + sheet);
          }
          if (i > 0) {
            s -= elem(fx, c - 1) * elem(x, c - 1);
          }
          if (j > 0) {
            s -= elem(fy, c - nx) * elem(x, c - nx);
          }
          if (k > 0) {
            s -= elem(fz, c - sheet) * elem(x, c - sheet);
          }
          y[c] = s;
        }
      }
    }
    for (const f of this.fans) {
      if (f.kf !== 0) {
        addWallFan(f, x, y);
      }
    }
  }
}
