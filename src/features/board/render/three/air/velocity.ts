// The speed of the air from its potential (`solve.ts`).
import type { AirGrid } from './grid';
import { elem } from './elem';

/** A face the fan's air crosses and the speed it has there for each unit of the fan's flow: the cell-centred speed gets it (see `velocityOf`). */
export interface Jet {
  c: number;
  /** The cell on the other side of the fan's plane (an inner fan), or -1 (a wall fan: the air comes in from the room through the wall). */
  to: number;
  axis: 0 | 1 | 2;
  /** Units per second per unit of the fan's flow, signed along +axis. */
  v: number;
}

/** The open share of a face below which it is a wall to the speed of the air. */
const FACE_MIN = 1e-3;

/** The speeds on the faces, summed on the cells (x, y, z per cell) and counted. */
class FaceSums {
  readonly sum: Float64Array;
  readonly cnt: Uint8Array;

  constructor(cells: number) {
    this.sum = new Float64Array(3 * cells);
    this.cnt = new Uint8Array(3 * cells);
  }

  /** A face's speed `v`, seen by the component `a` and by the same one of the cell `step` further on. */
  add(a: number, step: number, v: number): void {
    for (const at of [a, a + step]) {
      this.sum[at] = elem(this.sum, at) + v;
      this.cnt[at] = elem(this.cnt, at) + 1;
    }
  }

  mean(a: number): number {
    const n = elem(this.cnt, a);
    return n ? elem(this.sum, a) / n : 0;
  }
}

/** The gradient of `phi` on each face with air through it. */
function addFaces(s: FaceSums, g: AirGrid, phi: Float64Array): void {
  const [nx, ny, nz] = g.n,
    [hx, hy, hz] = g.h,
    [fx, fy, fz] = g.face,
    sheet = nx * ny;
  // (a face counts when a thousandth of it is open or more: a wall's open share is a rounding error above zero, and the potential across it is the whole pressure of the room)
  const tx = (FACE_MIN * hy * hz) / hx,
    ty = (FACE_MIN * hx * hz) / hy,
    tz = (FACE_MIN * hx * hy) / hz;
  for (let k = 0, c = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, c++) {
        if (i < nx - 1 && elem(fx, c) > tx) {
          s.add(3 * c, 3, (elem(phi, c) - elem(phi, c + 1)) / hx);
        }
        if (j < ny - 1 && elem(fy, c) > ty) {
          s.add(3 * c + 1, 3 * nx, (elem(phi, c) - elem(phi, c + nx)) / hy);
        }
        if (k < nz - 1 && elem(fz, c) > tz) {
          s.add(3 * c + 2, 3 * sheet, (elem(phi, c) - elem(phi, c + sheet)) / hz);
        }
      }
    }
  }
}

/** The fan's own flow: on its face (both cells see it) or, on the wall, through a face of the room's side (only the one cell, and the face counts). */
function addJets(s: FaceSums, jets: readonly Jet[], q: number): void {
  for (const j of jets) {
    const a = 3 * j.c + j.axis,
      v = j.v * q;
    s.sum[a] = elem(s.sum, a) + v;
    if (j.to >= 0) {
      const b = 3 * j.to + j.axis;
      s.sum[b] = elem(s.sum, b) + v;
    } else {
      s.cnt[a] = elem(s.cnt, a) + 1;
    }
  }
}

/**
 * The speed of the air in each cell for the potential `phi`: the gradient on each face with air through it, averaged over the cell's two faces, plus the
 * fan's own flow on the faces it crosses (`jets`, times the fan's flow `q`), held under `cap`. (The air that passes a part of a cell goes at the gradient:
 * the open share only says how much of the face is open.) Stored as x, y, z per cell.
 */
export function velocityOf(
  g: AirGrid,
  phi: Float64Array,
  { jets, q, cap }: { jets: readonly Jet[]; q: number; cap: number },
): Float32Array {
  const sums = new FaceSums(g.cells);
  addFaces(sums, g, phi);
  addJets(sums, jets, q);
  const out = new Float32Array(3 * g.cells);
  for (let c = 0; c < g.cells; c++) {
    const u = sums.mean(3 * c),
      v = sums.mean(3 * c + 1),
      w = sums.mean(3 * c + 2);
    const m = Math.hypot(u, v, w),
      s = m > cap ? cap / m : 1;
    out[3 * c] = u * s;
    out[3 * c + 1] = v * s;
    out[3 * c + 2] = w * s;
  }
  return out;
}
