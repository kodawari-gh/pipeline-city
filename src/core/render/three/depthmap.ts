// The depth map (contact.ts re-exports it): the surfaces already placed, seen along one axis. Pure maths on geometry in place; no DOM.
import type { BufferGeometry } from 'three';

/** World axes: 0 x, 1 y, 2 z. */
export type Axis = 0 | 1 | 2;
export type V3 = readonly [number, number, number];

/** The axis after each axis (x, y, z, then x again). */
const NEXT: readonly [Axis, Axis, Axis] = [1, 2, 0];

const softplus = (x: number): number => (x > 30 ? x : Math.log1p(Math.exp(x)));

/**
 * The surfaces already placed, seen from one side of an axis: over a grid on the two other axes, how far out along `side` they reach (a
 * pillow comes down onto the mattress: y, +1; it leans back onto the headboard: z, +1, the headboard's front). A thing that comes from that
 * side keeps its vertices beyond it. Only for what is wholly on the far side: a support under the thing, not one beside it.
 */
export class DepthMap {
  readonly axis: Axis;
  readonly side: 1 | -1;
  readonly cell: number;
  private readonly d: Float32Array;
  private readonly ua: Axis;
  private readonly va: Axis;
  private readonly u0: number;
  private readonly v0: number;
  readonly nu: number;
  readonly nv: number;

  /** `min` and `max`: the box the map covers (its extent along `axis` is not used); `cell`: the grid's pitch. */
  constructor(grid: { axis: Axis; side: 1 | -1; min: V3; max: V3; cell: number }) {
    const { axis, side, min, max, cell } = grid;
    this.axis = axis;
    this.side = side;
    this.cell = cell;
    this.ua = NEXT[axis];
    this.va = NEXT[this.ua];
    this.u0 = min[this.ua];
    this.v0 = min[this.va];
    this.nu = Math.max(1, Math.ceil((max[this.ua] - this.u0) / cell));
    this.nv = Math.max(1, Math.ceil((max[this.va] - this.v0) / cell));
    this.d = new Float32Array(this.nu * this.nv).fill(-Infinity);
  }

  private put(u: number, v: number, h: number): void {
    const i = Math.floor((u - this.u0) / this.cell),
      j = Math.floor((v - this.v0) / this.cell);
    if (i < 0 || j < 0 || i >= this.nu || j >= this.nv) {
      return;
    }
    const k = j * this.nu + i,
      now = this.d[k];
    if (now !== undefined && h > now) {
      this.d[k] = h;
    }
  }

  /** The triangles of a geometry (its vertices where it stands), sampled at half a cell. */
  add(geo: BufferGeometry): this {
    const p = geo.getAttribute('position'),
      idx = geo.index,
      n = idx ? idx.count : p.count;
    const at = (i: number): V3 => [p.getX(i), p.getY(i), p.getZ(i)];
    for (let t = 0; t + 2 < n; t += 3) {
      const a = at(idx ? idx.getX(t) : t),
        b = at(idx ? idx.getX(t + 1) : t + 1),
        c = at(idx ? idx.getX(t + 2) : t + 2);
      // (a triangle wholly off the map is not sampled)
      const lo = (k: Axis, o: number) =>
          Math.min(a[k], b[k], c[k]) > o + (k === this.ua ? this.nu : this.nv) * this.cell,
        hi = (k: Axis, o: number) => Math.max(a[k], b[k], c[k]) < o;
      if (lo(this.ua, this.u0) || lo(this.va, this.v0) || hi(this.ua, this.u0) || hi(this.va, this.v0)) {
        continue;
      }
      const span = Math.max(
        Math.hypot(a[this.ua] - b[this.ua], a[this.va] - b[this.va]),
        Math.hypot(b[this.ua] - c[this.ua], b[this.va] - c[this.va]),
        Math.hypot(c[this.ua] - a[this.ua], c[this.va] - a[this.va]),
      );
      const m = Math.max(1, Math.ceil((span / this.cell) * 2));
      for (let i = 0; i <= m; i++) {
        for (let j = 0; i + j <= m; j++) {
          const wa = i / m,
            wb = j / m,
            wc = 1 - wa - wb;
          const q = (k: Axis) => a[k] * wa + b[k] * wb + c[k] * wc;
          this.put(q(this.ua), q(this.va), this.side * q(this.axis));
        }
      }
    }
    return this;
  }

  /** A flat face at `level` along the axis over the rect `min`..`max` of the two other axes (a mattress's top, a headboard's front). */
  face(level: number, min: V3, max: V3): this {
    for (let j = 0; j < this.nv; j++) {
      for (let i = 0; i < this.nu; i++) {
        const u = this.u0 + (i + 0.5) * this.cell,
          v = this.v0 + (j + 0.5) * this.cell;
        if (u >= min[this.ua] && u <= max[this.ua] && v >= min[this.va] && v <= max[this.va]) {
          this.put(u, v, this.side * level);
        }
      }
    }
    return this;
  }

  /** How far out along `side` the surfaces reach over a point (its own value on the axis is not read): -Infinity where there is none. */
  height(p: V3): number {
    const fu = (p[this.ua] - this.u0) / this.cell - 0.5,
      fv = (p[this.va] - this.v0) / this.cell - 0.5;
    const i = Math.floor(fu),
      j = Math.floor(fv),
      tu = fu - i,
      tv = fv - j;
    const get = (a: number, b: number) =>
      a < 0 || b < 0 || a >= this.nu || b >= this.nv ? -Infinity : (this.d[b * this.nu + a] ?? Number.NaN);
    const h00 = get(i, j),
      h10 = get(i + 1, j),
      h01 = get(i, j + 1),
      h11 = get(i + 1, j + 1);
    if (h00 > -Infinity && h10 > -Infinity && h01 > -Infinity && h11 > -Infinity) {
      return (h00 * (1 - tu) + h10 * tu) * (1 - tv) + (h01 * (1 - tu) + h11 * tu) * tv;
    }
    // at the edge of a surface: the highest of what is there, so a vertex just past it is still held
    return Math.max(h00, h10, h01, h11);
  }

  /** The least gap between a geometry and the surfaces, along the axis (negative: it is in them; Infinity: nothing under it). */
  clearance(geo: BufferGeometry): number {
    const p = geo.getAttribute('position');
    let gap = Infinity;
    for (let i = 0; i < p.count; i++) {
      const v: V3 = [p.getX(i), p.getY(i), p.getZ(i)],
        h = this.height(v);
      if (h > -Infinity) {
        gap = Math.min(gap, this.side * v[this.axis] - h);
      }
    }
    return gap;
  }

  /** Move a geometry along the axis till its gap to the surfaces is `gap` (negative presses it in). Returns the move; nothing under it, no move. */
  settle(geo: BufferGeometry, gap = 0): number {
    const c = this.clearance(geo);
    if (c === Infinity) {
      return 0;
    }
    const move = -this.side * (c - gap),
      t: [number, number, number] = [0, 0, 0];
    t[this.axis] = move;
    geo.translate(t[0], t[1], t[2]);
    return move;
  }

  /**
   * Push each vertex that is in the surfaces back out onto them, as soft cloth gives where it is pressed: within `soft` of the surface it eases
   * out (a flat patch with a rounded edge), farther off it does not move; 0 is a hard stop.
   */
  conform(geo: BufferGeometry, soft = 0): void {
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const v: [number, number, number] = [p.getX(i), p.getY(i), p.getZ(i)],
        h = this.height(v);
      if (h === -Infinity) {
        continue;
      }
      const s = this.side * v[this.axis];
      const out = soft > 0 ? h + soft * softplus((s - h) / soft) : Math.max(s, h);
      if (out === s) {
        continue;
      }
      v[this.axis] = this.side * out;
      p.setXYZ(i, v[0], v[1], v[2]);
    }
    p.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }
}
