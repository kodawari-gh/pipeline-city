// The parts that heat the air: which are near each cell, the heat they give a parcel there, and the warm parcels each owes.
import { elem } from './elem';
import type { AirGrid, V3 } from './grid';
import { M3, RHO_CP, TAKE_GAIN, U_REF } from './partConst';
import type * as plan from './plan';

export interface PartRt {
  id: string;
  lo: V3;
  hi: V3;
  tempC: number;
  rate: number;
  ua: number;
  powerW: number;
  porous: boolean;
  key: string;
}

/** A parcel of air as the parts meet it: where it is, how fast it goes, and the seconds shown it spends there. */
export interface Parcel {
  to: V3;
  speed: number;
  dtp: number;
}

/** The volume between two corners, units cubed (at least 1). */
const vol = (a: Readonly<V3>, b: Readonly<V3>): number => Math.max(1, (b[0] - a[0]) * (b[1] - a[1]) * (b[2] - a[2]));

/** A part's runtime entry: its box grown by its reach, and how fast it takes heat into the air in play. */
function partRt(p: plan.AirPart): PartRt {
  const lo: V3 = [p.min[0] - p.reach, p.min[1] - p.reach, p.min[2] - p.reach],
    hi: V3 = [p.max[0] + p.reach, p.max[1] + p.reach, p.max[2] + p.reach];
  // the air in play: the part's own box for fins, the shell round it for a plain part
  const v = (p.porous ? vol(p.min, p.max) : vol(lo, hi) - vol(p.min, p.max)) / M3;
  return {
    id: p.id,
    lo,
    hi,
    tempC: p.tempC,
    rate: Math.min(60, (TAKE_GAIN * p.ua) / (RHO_CP * v)),
    ua: p.ua,
    powerW: p.powerW,
    porous: p.porous,
    key: p.id,
  };
}

/** The first and last cell along an axis that a part's grown box touches. */
function span(g: AirGrid, p: PartRt, a: 0 | 1 | 2): [number, number] {
  return [
    Math.max(0, Math.floor((p.lo[a] - g.min[a]) / g.h[a])),
    Math.min(g.n[a] - 1, Math.floor((p.hi[a] - g.min[a]) / g.h[a])),
  ];
}

/** The cells a part's grown box touches. */
function cellsOf(g: AirGrid, p: PartRt): number[] {
  const out: number[] = [];
  const [i0, i1] = span(g, p, 0),
    [j0, j1] = span(g, p, 1),
    [k0, k1] = span(g, p, 2);
  for (let k = k0; k <= k1; k++) {
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        out.push(g.index(i, j, k));
      }
    }
  }
  return out;
}

/** Is a point in a part's grown box? */
function holds({ lo, hi }: PartRt, [x, y, z]: Readonly<V3>): boolean {
  return !(x < lo[0] || x > hi[0] || y < lo[1] || y > hi[1] || z < lo[2] || z > hi[2]);
}

export class PartHeat {
  list: PartRt[] = [];
  /** Per part, the warm parcels it owes (a fraction builds up between frames). */
  private warm = new Float32Array(0);
  private start = new Int32Array(0);
  private near = new Int32Array(0);
  private key = '';

  constructor(private readonly grid: AirGrid) {}

  /** Take the parts as they are now. Their boxes are cut into the grid once (when the set or the boxes change). */
  set(parts: readonly plan.AirPart[]): void {
    const key = parts.map((p) => `${p.id}${p.min.join(',')}${p.max.join(',')}${String(p.porous)}`).join('|');
    const rt = parts.map((p) => partRt(p));
    if (key !== this.key) {
      this.key = key;
      this.cut(rt);
    }
    this.list = rt;
    if (this.warm.length !== rt.length) {
      this.warm = new Float32Array(rt.length);
    }
  }

  private cut(rt: readonly PartRt[]): void {
    const { cells } = this.grid;
    const counts = new Int32Array(cells + 1),
      pairs: [number, number][] = [];
    for (const [pi, p] of rt.entries()) {
      for (const c of cellsOf(this.grid, p)) {
        pairs.push([c, pi]);
        counts[c + 1] = elem(counts, c + 1) + 1;
      }
    }
    this.start = new Int32Array(cells + 1);
    for (let c = 0; c < cells; c++) {
      this.start[c + 1] = elem(this.start, c) + elem(counts, c + 1);
    }
    this.near = new Int32Array(pairs.length);
    const fill = this.start.slice(0, cells);
    for (const [c, pi] of pairs) {
      const at = elem(fill, c);
      this.near[at] = pi;
      fill[c] = at + 1;
    }
  }

  /** The heat the parts a parcel of air is in give it (into `T[i]`), by each part's coefficient and the speed of the air over it. */
  heat(T: Float32Array, i: number, { to, speed, dtp }: Parcel): void {
    const c = this.grid.cellAt(to[0], to[1], to[2]);
    if (c < 0) {
      return;
    }
    for (let n = elem(this.start, c); n < elem(this.start, c + 1); n++) {
      const p = this.list[elem(this.near, n)];
      if (!p || !holds(p, to) || p.rate <= 0) {
        continue;
      }
      // forced convection: more air over the surface carries more heat. In still air a part still gives its natural share.
      const f = Math.max(0.35, Math.min(2.2, (speed / U_REF) ** 0.6));
      T[i] = elem(T, i) + (p.tempC - elem(T, i)) * (1 - Math.exp(-p.rate * f * dtp));
    }
  }

  /** Part `k` owes `more` warm parcels on top of what it did: the whole ones are due now. */
  due(k: number, more: number): number {
    this.warm[k] = elem(this.warm, k) + more;
    const whole = Math.floor(elem(this.warm, k));
    this.warm[k] = elem(this.warm, k) - whole;
    return whole;
  }
}
