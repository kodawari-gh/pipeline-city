// The air's flow (docs/render/air.md): a potential flow through the grid, with the cells' open shares as the medium. A fan puts a flux through a plane
// of the grid: a wall fan takes air from the room (or gives it back) through the wall, an inner fan (a cooler's, a card's) takes it from the cells
// behind its plane and gives it to the cells before it. A fan's flow falls as pressure builds against it: a wall fan by its stiffness `kf`, an inner
// fan by the conduction of the faces it sits on. The flow is linear in the fans' flows, so each fan is solved ALONE once (a "basis"), and the machine's
// air at any fan speeds is the sum of the bases weighted by the speeds. The solve is a preconditioned conjugate gradient (`cg.ts`) on the grid, matrix-free
// (`op.ts`), run a slice per frame. Pure TS.
import { must } from '@/core/render/must';
import * as gridMod from './grid';
import { Cg } from './cg';
import { Op } from './op';
import * as velocity from './velocity';

/** A fan as the solver sees it. */
export interface AirFanDef {
  id: string;
  /** The cells of the fan and each one's share: positive where the fan puts air in, negative where it takes air out. */
  cells: number[];
  w: number[];
  /** The flow at full speed, units cubed per second. */
  q: number;
  /** A wall fan's flow falls by this much for each unit of pressure (the potential, units squared per second) against it. Inner fans have none. */
  kf: number;
  jets: velocity.Jet[];
}

/** The speed no air goes past, units per second (a jet through a gap has to stay sane). */
export const V_MAX = 90_000;

/**
 * A fan on the case's wall. `wall` 0..5 is -x, +x, -y, +y, -z, +z; `centre`: where on it (the other two axes count). `into`: it blows room air in (else it
 * draws the case's air out). `q`: the flow at full speed; `kf`: the stiffness.
 */
export function wallFan(
  g: gridMod.AirGrid,
  id: string,
  fan: { wall: number; centre: gridMod.V3; shape: gridMod.Shape; into: boolean; q: number; kf: number },
): AirFanDef {
  const { wall, centre, shape, into, q, kf } = fan;
  const axis = gridMod.wallAxis(wall),
    hi = (wall & 1) === 1,
    half = g.h[axis] / 2,
    at: gridMod.V3 = [centre[0], centre[1], centre[2]];
  at[axis] = hi ? g.max[axis] : g.min[axis];
  const raw = g.footprint(at, axis, { ...shape, shift: hi ? -half : half }),
    [u, v] = gridMod.planeAxes(axis),
    cellArea = (g.h[u] ?? 0) * (g.h[v] ?? 0);
  // (a cell that is all wall takes no air: a fan against a part has only the rest of its disc)
  const keep = raw.cells.map((c) => !g.solid(c)),
    cells = raw.cells.filter((_, n) => keep[n] === true),
    area = raw.area.filter((_, n) => keep[n] === true),
    total = area.reduce((a, b) => a + b, 0) || 1;
  // the air moves along +axis when it comes in at the low wall or goes out at the high one
  const dir = (hi ? -1 : 1) * (into ? 1 : -1),
    sign = into ? 1 : -1;
  return {
    id,
    q,
    kf,
    cells,
    w: area.map((a) => (sign * a) / total),
    jets: cells.map((c, n) => ({ c, to: -1, axis, v: (dir * (area[n] ?? 0)) / total / cellArea })),
  };
}

/** A fan inside the case: it moves air along `axis` in the direction `dir` (+1 or -1) across the plane through `at`, from the cells behind to the cells before. */
export function innerFan(
  g: gridMod.AirGrid,
  id: string,
  fan: { at: gridMod.V3; axis: 0 | 1 | 2; dir: 1 | -1; shape: gridMod.Shape; q: number },
): AirFanDef {
  const { at, axis, dir, shape, q } = fan;
  // the plane is snapped to the grid's face next to it: the two layers of cells on either side
  const h = g.h[axis],
    face = Math.min(g.n[axis] - 1, Math.max(1, Math.round((at[axis] - g.min[axis]) / h))),
    up = face - (dir > 0 ? 1 : 0),
    centre: gridMod.V3 = [at[0], at[1], at[2]];
  centre[axis] = g.min[axis] + (up + 0.5) * h;
  const f = g.footprint(centre, axis, shape),
    step = [1, g.n[0], g.n[0] * g.n[1]][axis] ?? 1,
    [u, v] = gridMod.planeAxes(axis),
    cellArea = (g.h[u] ?? 0) * (g.h[v] ?? 0);
  // (a column whose cells are a wall, or leave the grid, has no air to move: the rest of the disc carries the fan's flow)
  const cols = f.cells.flatMap((c, n) => {
    const to = c + dir * step,
      k = (Math.floor(c / step) % g.n[axis]) + dir;
    return k >= 0 && k < g.n[axis] && !g.solid(c) && !g.solid(to) ? [{ c, to, a: f.area[n] ?? 0 }] : [];
  });
  const total = cols.reduce((a, x) => a + x.a, 0) || 1,
    cells: number[] = [],
    w: number[] = [],
    jets: velocity.Jet[] = [];
  for (const { c, to, a } of cols) {
    cells.push(c, to);
    w.push(-a / total, a / total);
    jets.push({ c, to, axis, v: (dir * a) / total / cellArea });
  }
  return { id, q, kf: 0, cells, w, jets };
}

/** The fans' flow in the case, solved fan by fan (`run`), mixed by the fans' speeds (`setLevel`, `mix`) and read at any point (`sample`). */
export class AirField {
  /** The current speed of the air in each cell (x, y, z), the bases mixed by the fans' levels. */
  readonly u: Float32Array;
  /** Each fan's own field and potential: undefined until solved. */
  private readonly bases: (Float32Array | undefined)[];
  private readonly phis: (Float64Array | undefined)[];
  private readonly level: number[];
  private readonly op: Op;
  private cg: Cg | null = null;
  private next = 0;
  private dirty = true;

  constructor(
    readonly grid: gridMod.AirGrid,
    readonly fans: readonly AirFanDef[],
  ) {
    this.u = new Float32Array(3 * grid.cells);
    this.bases = Array.from<Float32Array | undefined>({ length: fans.length });
    this.phis = Array.from<Float64Array | undefined>({ length: fans.length });
    this.level = fans.map(() => 0);
    this.op = new Op(grid, fans);
  }

  /** Every fan has been solved. */
  get ready(): boolean {
    return this.next >= this.fans.length;
  }

  /** Solve for up to `ms` milliseconds, one fan at a time. Returns whether all fans are done. */
  run(ms: number): boolean {
    const end = performance.now() + ms;
    while (!this.ready) {
      const fan = must(this.fans[this.next], 'fan to solve');
      this.cg ??= new Cg(this.op, this.rhs(fan), 1e-4);
      while (!this.cg.step(4)) {
        if (performance.now() >= end) {
          return false;
        }
      }
      this.phis[this.next] = this.cg.x;
      this.bases[this.next] = velocity.velocityOf(this.grid, this.cg.x, { jets: fan.jets, q: fan.q, cap: V_MAX });
      this.cg = null;
      this.next++;
      this.dirty = true;
      if (performance.now() >= end) {
        break;
      }
    }
    return this.ready;
  }

  /** The right-hand side of one fan alone, at full speed. */
  private rhs(f: AirFanDef): Float64Array {
    const b = new Float64Array(this.grid.cells);
    for (const [n, c] of f.cells.entries()) {
      b[c] = (b[c] ?? 0) + f.q * (f.w[n] ?? 0);
    }
    return b;
  }

  /** How hard fan `i` runs, 0 to 1 (more is allowed: a fast fan). */
  setLevel(i: number, v: number): void {
    if (Math.abs(v - (this.level[i] ?? 0)) < 1e-4) {
      return;
    }
    this.level[i] = v;
    this.dirty = true;
  }

  /** Mix the bases by the levels (only when something changed): the field the particles read. */
  mix(): void {
    if (!this.dirty) {
      return;
    }
    this.dirty = false;
    const { u } = this;
    u.fill(0);
    for (const [i, b] of this.bases.entries()) {
      const f = this.level[i] ?? 0;
      if (!b || f === 0) {
        continue;
      }
      for (let c = 0; c < u.length; c++) {
        u[c] = (u[c] ?? 0) + f * (b[c] ?? 0);
      }
    }
    // (each basis is under the cap, the sum may not be)
    for (let c = 0; c < u.length; c += 3) {
      const x = u[c] ?? 0,
        y = u[c + 1] ?? 0,
        z = u[c + 2] ?? 0,
        m = Math.hypot(x, y, z);
      if (m > V_MAX) {
        const s = V_MAX / m;
        u[c] = x * s;
        u[c + 1] = y * s;
        u[c + 2] = z * s;
      }
    }
  }

  /** The potential of the mixed flow in a cell (units squared per second): the pressure the fans make there. */
  pressure(c: number): number {
    let p = 0;
    for (const [i, phi] of this.phis.entries()) {
      if (phi) {
        p += (this.level[i] ?? 0) * (phi[c] ?? 0);
      }
    }
    return p;
  }

  /** The air's speed at a point, by trilinear interpolation of the cells (a cell of wall counts as still: the air slows near a wall). Into `out`. */
  sample([x, y, z]: Readonly<gridMod.V3>, out: gridMod.V3): gridMod.V3 {
    const g = this.grid,
      [nx, ny, nz] = g.n,
      { u } = this;
    const fx = Math.min(nx - 1, Math.max(0, (x - g.min[0]) / g.h[0] - 0.5)),
      fy = Math.min(ny - 1, Math.max(0, (y - g.min[1]) / g.h[1] - 0.5)),
      fz = Math.min(nz - 1, Math.max(0, (z - g.min[2]) / g.h[2] - 0.5));
    const i = Math.min(nx - 2, Math.floor(fx)),
      j = Math.min(ny - 2, Math.floor(fy)),
      k = Math.min(nz - 2, Math.floor(fz)),
      tx = fx - i,
      ty = fy - j,
      tz = fz - k;
    const c0 = i + nx * (j + ny * k),
      dx = 1,
      dy = nx,
      dz = nx * ny;
    let a = 0,
      b = 0,
      c = 0;
    for (let n = 0; n < 8; n++) {
      const ox = n & 1,
        oy = (n >> 1) & 1,
        oz = n >> 2,
        w = (ox ? tx : 1 - tx) * (oy ? ty : 1 - ty) * (oz ? tz : 1 - tz),
        cell = 3 * (c0 + ox * dx + oy * dy + oz * dz);
      a += w * (u[cell] ?? 0);
      b += w * (u[cell + 1] ?? 0);
      c += w * (u[cell + 2] ?? 0);
    }
    out[0] = a;
    out[1] = b;
    out[2] = c;
    return out;
  }
}
