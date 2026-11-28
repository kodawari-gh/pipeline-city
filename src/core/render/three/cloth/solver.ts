// The cloth solver (docs/render/cloth.md): extended position-based dynamics in small steps (one pass of the constraints a step, many steps).
// The bake runs it offline, never in a frame. Stretch is held hard along the triangles' sides, bending is soft across them, sewn pairs are
// pulled together at a set speed until they meet. The cloth keeps `thickness` off the solids, with friction, and points that are not
// neighbours keep `self` apart (a hash grid), so folded layers do not pass through each other. Pure maths.
import type { ClothMesh } from './pattern';
import { SelfCollision } from './selfcollide';
import { gradient } from './solid';
import type * as solidTypes from './solid';

export interface ClothParams {
  /** Steps a second. */
  rate: number;
  /** How far the cloth keeps off the solids (mm). */
  thickness: number;
  /** How far apart points keep that are not neighbours (mm; 0: no self-collision). */
  self: number;
  /**
   * Stretch compliance: higher is softer. Keep it above 0: sides that cannot all be at their length (a seam a hair longer than its mate)
   * make a hard cloth shiver.
   */
  stretch: number;
  /** Bending compliance: higher is softer. */
  bend: number;
  /** Friction on the solids: static, sliding. */
  friction: readonly [number, number];
}

export interface Phase {
  /** Seconds of cloth time. */
  time: number;
  /** Down, in mm/s² (0 while the pieces are sewn). */
  gravity: number;
  solid: solidTypes.Sdf;
  /**
   * How fast the seams close (mm/s); Infinity holds them shut. Sew with `keep` 0: a seam that closes while the cloth keeps its speed pumps
   * it up (the pieces start near their seams, so sewing is a short pull).
   */
  sew: number;
  /** The share of its speed the cloth keeps after a second (air drag); 0 keeps none: it moves only as it is pulled (sewing). */
  keep: number;
  /** An extra acceleration (a push, wind) on a point: added to `out`. */
  push?: (at: PushedPoint, out: [number, number, number]) => void;
}

/** A point a phase may push: of piece `piece`, at (x, y, z), at the phase's time `t`. */
interface PushedPoint {
  piece: number;
  x: number;
  y: number;
  z: number;
  t: number;
}

const MAX_SPEED = 4000;
/** How far (mm, across) each point starts off where its piece is placed. */
const JITTER = 1;

export class Cloth {
  readonly p: Float64Array;
  private readonly q: Float64Array;
  private readonly v: Float64Array;
  private readonly layers: SelfCollision;
  /** How far each point is known to be from the solids, less how far it has moved since: it is tested again only when that runs low. */
  private readonly clear: Float64Array;

  constructor(
    readonly mesh: ClothMesh,
    readonly o: ClothParams,
  ) {
    const { n } = mesh;
    this.p = Float64Array.from(mesh.start);
    // a flat piece pushed together along itself folds over within its plane and never stills: it starts a hair off it, so it buckles
    for (let k = 0, s = 1; k < 3 * n; k++) {
      s = (s * 16_807) % 2_147_483_647;
      this.p[k] = this.p[k]! + (s / 2_147_483_647 - 0.5) * JITTER;
    }
    this.q = Float64Array.from(this.p);
    this.v = new Float64Array(3 * n);
    this.layers = new SelfCollision(mesh);
    this.clear = new Float64Array(n);
  }

  /** Step the cloth through a phase. */
  run(ph: Phase): void {
    const steps = Math.max(1, Math.round(ph.time * this.o.rate)),
      dt = ph.time / steps;
    this.clear.fill(-Infinity);
    for (let s = 0; s < steps; s++) {
      this.step(ph, dt, s * dt);
    }
  }

  private step(ph: Phase, dt: number, t: number): void {
    const { p, q, v, mesh: m, o } = this;
    this.fall(ph, dt, t);
    this.close(ph.sew * dt);
    this.lengths(m.edges, m.rest, o.stretch / (dt * dt));
    this.lengths(m.bends, m.bendRest, o.bend / (dt * dt));
    if (o.self > 0) {
      this.layers.pass(p, q, o.self);
    }
    this.collide(ph.solid);
    const inv = 1 / dt;
    for (let k = 0; k < 3 * m.n; k++) {
      v[k] = (p[k]! - q[k]!) * inv;
    }
  }

  /** Moves each point on by its speed, with gravity, the phase's push and the air's drag; `q` keeps where it was. */
  private fall(ph: Phase, dt: number, t: number): void {
    const { p, q, v, mesh: m } = this,
      { n } = m,
      damp = ph.keep ** dt,
      acc: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const k = 3 * i;
      acc[0] = 0;
      acc[1] = -ph.gravity;
      acc[2] = 0;
      ph.push?.({ piece: m.piece[i]!, x: p[k]!, y: p[k + 1]!, z: p[k + 2]!, t }, acc);
      let vx = (v[k]! + acc[0] * dt) * damp,
        vy = (v[k + 1]! + acc[1] * dt) * damp,
        vz = (v[k + 2]! + acc[2] * dt) * damp;
      const sp = Math.hypot(vx, vy, vz);
      if (sp > MAX_SPEED) {
        vx *= MAX_SPEED / sp;
        vy *= MAX_SPEED / sp;
        vz *= MAX_SPEED / sp;
      }
      q[k] = p[k]!;
      q[k + 1] = p[k + 1]!;
      q[k + 2] = p[k + 2]!;
      p[k] = p[k]! + vx * dt;
      p[k + 1] = p[k + 1]! + vy * dt;
      p[k + 2] = p[k + 2]! + vz * dt;
    }
  }

  /** The seams close at their speed, each side half the way, at most `reach` mm. */
  private close(reach: number): void {
    const { p, mesh: m } = this;
    for (let e = 0; e < m.sewn.length; e += 2) {
      const a = 3 * m.sewn[e]!,
        b = 3 * m.sewn[e + 1]!;
      const dx = p[b]! - p[a]!,
        dy = p[b + 1]! - p[a + 1]!,
        dz = p[b + 2]! - p[a + 2]!,
        d = Math.hypot(dx, dy, dz);
      if (d < 1e-9) {
        continue;
      }
      const k = (0.5 * Math.min(d, reach)) / d;
      p[a] = p[a]! + dx * k;
      p[a + 1] = p[a + 1]! + dy * k;
      p[a + 2] = p[a + 2]! + dz * k;
      p[b] = p[b]! - dx * k;
      p[b + 1] = p[b + 1]! - dy * k;
      p[b + 2] = p[b + 2]! - dz * k;
    }
  }

  /** One pass of distance constraints with compliance `a` (already over dt²): each point of a pair takes half the correction. */
  private lengths(pairs: Uint32Array, rest: Float64Array, a: number): void {
    const { p } = this,
      w = 1 / (2 + a);
    for (let e = 0, c = 0; e < pairs.length; e += 2, c++) {
      const i = 3 * pairs[e]!,
        j = 3 * pairs[e + 1]!;
      const dx = p[j]! - p[i]!,
        dy = p[j + 1]! - p[i + 1]!,
        dz = p[j + 2]! - p[i + 2]!,
        d = Math.hypot(dx, dy, dz);
      if (d < 1e-9) {
        continue;
      }
      const k = ((d - rest[c]!) * w) / d;
      p[i] = p[i]! + dx * k;
      p[i + 1] = p[i + 1]! + dy * k;
      p[i + 2] = p[i + 2]! + dz * k;
      p[j] = p[j]! - dx * k;
      p[j + 1] = p[j + 1]! - dy * k;
      p[j + 2] = p[j + 2]! - dz * k;
    }
  }

  /** Out of the solids to `thickness` off them; friction takes back the slide along the surface this step, as far as the push allows. */
  private collide(f: solidTypes.Sdf): void {
    const { p, q, o, clear } = this,
      { n } = this.mesh,
      g: [number, number, number] = [0, 0, 0],
      [ms, mk] = o.friction;
    for (let i = 0; i < n; i++) {
      const k = 3 * i;
      clear[i] = clear[i]! - Math.hypot(p[k]! - q[k]!, p[k + 1]! - q[k + 1]!, p[k + 2]! - q[k + 2]!);
      if (clear[i]! > o.thickness + 1) {
        continue;
      }
      const free = f(p[k]!, p[k + 1]!, p[k + 2]!),
        d = free - o.thickness;
      clear[i] = Math.max(free, o.thickness);
      if (d >= 0) {
        continue;
      }
      gradient(f, [p[k]!, p[k + 1]!, p[k + 2]!], g);
      p[k] = p[k]! - g[0] * d;
      p[k + 1] = p[k + 1]! - g[1] * d;
      p[k + 2] = p[k + 2]! - g[2] * d;
      const mx = p[k]! - q[k]!,
        my = p[k + 1]! - q[k + 1]!,
        mz = p[k + 2]! - q[k + 2]!,
        along = mx * g[0] + my * g[1] + mz * g[2];
      const tx = mx - along * g[0],
        ty = my - along * g[1],
        tz = mz - along * g[2],
        slide = Math.hypot(tx, ty, tz),
        depth = -d;
      if (slide < 1e-12) {
        continue;
      }
      const back = slide < ms * depth ? 1 : Math.min(1, (mk * depth) / slide);
      p[k] = p[k]! - tx * back;
      p[k + 1] = p[k + 1]! - ty * back;
      p[k + 2] = p[k + 2]! - tz * back;
    }
  }

  /** How settled it is: the widest open seam, the most stretched side (share over its rest), the fastest point (mm/s). */
  stats(): { seam: number; stretch: number; speed: number } {
    const { p, v, mesh: m } = this;
    let seam = 0,
      stretch = 0,
      speed = 0;
    for (let e = 0; e < m.sewn.length; e += 2) {
      const a = 3 * m.sewn[e]!,
        b = 3 * m.sewn[e + 1]!;
      seam = Math.max(seam, Math.hypot(p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!));
    }
    for (let e = 0, c = 0; e < m.edges.length; e += 2, c++) {
      const a = 3 * m.edges[e]!,
        b = 3 * m.edges[e + 1]!;
      stretch = Math.max(
        stretch,
        Math.hypot(p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!) / m.rest[c]! - 1,
      );
    }
    for (let i = 0; i < m.n; i++) {
      speed = Math.max(speed, Math.hypot(v[3 * i]!, v[3 * i + 1]!, v[3 * i + 2]!));
    }
    return { seam, stretch, speed };
  }
}
