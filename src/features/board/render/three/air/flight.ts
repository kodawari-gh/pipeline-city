// How one particle of the air moves in a step: the case's air rides the solved field, the halo rides its rays outside.
import { collide, inside, reach, wallSide } from './collide';
import { elem } from './elem';
import type { V3 } from './grid';
import type { Parcel } from './partHeat';
import {
  AIR,
  BUOY,
  EXHAUST,
  HALO_TAKE,
  JET_LIFE,
  JET_LIFE_SPREAD,
  JET_TAU,
  MIX_TAU,
  OUT_BUOY,
  OUT_MIX_TAU,
  SINK_END,
  SINK_R,
  SPEED_MIN,
  SPREAD,
  TIME_SCALE,
  TRAIL,
  TURB,
  TURB_BASE,
  TURB_OUT,
  TURB_TAU,
} from './partConst';
import * as spawns from './spawns';

/** What a step's length makes of the time constants: the seconds shown, and how far things mix and eddies last in them. */
export interface Ease {
  dtp: number;
  mixK: number;
  eddyK: number;
  eddyS: number;
  outK: number;
}

/** Set `out` for a step of `dt` seconds. */
export function easing(dt: number, out: Ease): void {
  const dtp = Math.min(dt, 0.05) * TIME_SCALE,
    eddyK = Math.exp(-dtp / TURB_TAU);
  out.dtp = dtp;
  out.mixK = 1 - Math.exp(-dtp / MIX_TAU);
  out.eddyK = eddyK;
  out.eddyS = Math.sqrt(1 - eddyK * eddyK);
  out.outK = 1 - Math.exp(-dtp / OUT_MIX_TAU);
}

/** What came of a particle's step: it moved, it is gone (to be removed), or it left the case to go on as a jet. */
export type Fate = 'moved' | 'gone' | 'left';

export class AirFlight extends spawns.AirSpawns {
  /** The particle that moved last: where to, how fast, and how bright its distance from the case leaves it. */
  protected readonly flow: Parcel & { fade: number } = { to: this.q, speed: 0, dtp: 0, fade: 1 };
  /** What the length of the step now makes of the time constants (set by each step). */
  protected readonly ease: Ease = { dtp: 0, mixK: 0, eddyK: 0, eddyS: 0, outK: 0 };
  /** The velocity of the halo's ray. */
  private readonly v: V3 = [0, 0, 0];

  /** Move particle `i` (its new place is in `flow`). */
  protected fly(i: number, env: spawns.AirEnv, ease: Ease): Fate {
    const h = i * TRAIL * 3,
      { o } = this;
    o[0] = elem(this.P, h);
    o[1] = elem(this.P, h + 1);
    o[2] = elem(this.P, h + 2);
    this.flow.dtp = ease.dtp;
    this.flow.speed = 0;
    this.flow.fade = 1;
    return this.K[i] === AIR ? this.flyAir(i, env, ease) : this.flyHalo(i, env, ease);
  }

  /** Eddies: a velocity that wanders and fades, so the streams are not combed. */
  private wander(i: number, keep: number, sg: number): void {
    for (let e = 3 * i; e < 3 * i + 3; e++) {
      this.eddy[e] = elem(this.eddy, e) * keep + sg * this.gauss();
    }
  }

  /** From `o` at velocity `v` and the eddy's, with `lift` upward, into `q` (over the step's `flow.dtp`). */
  private advance(i: number, v: Readonly<V3>, lift: number): void {
    const { o, q, eddy } = this,
      { dtp } = this.flow,
      e = 3 * i;
    q[0] = o[0] + (v[0] + elem(eddy, e)) * dtp;
    q[1] = o[1] + (v[1] + elem(eddy, e + 1) + lift) * dtp;
    q[2] = o[2] + (v[2] + elem(eddy, e + 2)) * dtp;
  }

  private flyAir(i: number, env: spawns.AirEnv, ease: Ease): Fate {
    const { sim, u, o, q, flow } = this;
    sim.field.sample(o, u);
    const speed = Math.hypot(u[0], u[1], u[2]),
      T = elem(this.T, i);
    flow.speed = speed;
    this.wander(i, ease.eddyK, TURB * (speed + TURB_BASE) * ease.eddyS);
    this.advance(i, u, BUOY * Math.max(-3, T - env.ambientC));
    const wall = collide(sim, o, q);
    if (wall >= 0) {
      return this.handOver(i, wall) ? 'left' : 'gone';
    }
    this.parts.heat(this.T, i, flow);
    const Tn = elem(this.T, i);
    if (Tn > env.mixC) {
      this.T[i] = Tn + (env.mixC - Tn) * ease.mixK;
    }
    return 'moved';
  }

  /** The halo's ray at `o`: a jet (slows) or room air drawn in (faster as it nears). Sets `v` and the speed; returns the eddies' share, or -1 on arrival. */
  private ride(i: number): number {
    const { aux, o, v, flow } = this,
      e = 3 * i;
    if (this.K[i] === EXHAUST) {
      flow.speed = elem(this.at, i) / (1 + elem(this.age, i) / JET_TAU);
      v[0] = elem(aux, e) * flow.speed;
      v[1] = elem(aux, e + 1) * flow.speed;
      v[2] = elem(aux, e + 2) * flow.speed;
      return 1;
    }
    const dx = elem(aux, e) - o[0],
      dy = elem(aux, e + 1) - o[1],
      dz = elem(aux, e + 2) - o[2],
      r = Math.hypot(dx, dy, dz);
    if (r < SINK_END) {
      return -1;
    }
    flow.speed = (elem(this.at, i) * SINK_R) / (r + SINK_R);
    v[0] = (dx / r) * flow.speed;
    v[1] = (dy / r) * flow.speed;
    v[2] = (dz / r) * flow.speed;
    // (the eddies die away as it reaches the opening)
    return Math.min(1, r / (3 * SINK_R));
  }

  /** The halo: a jet rides its ray and mixes into the room; room air drawn in rides its ray to the intake. */
  private flyHalo(i: number, env: spawns.AirEnv, ease: Ease): Fate {
    const jet = this.K[i] === EXHAUST,
      T = elem(this.T, i),
      tame = this.ride(i);
    if (tame < 0) {
      return 'gone';
    }
    this.wander(i, ease.eddyK, TURB_OUT * (this.flow.speed + TURB_BASE) * ease.eddyS * tame);
    const lift = jet ? OUT_BUOY * BUOY * Math.max(-3, T - env.ambientC) : 0;
    this.advance(i, this.v, lift);
    // (in the case again: a draw-in has arrived, a jet fell back on its wall)
    if (inside(this.sim.grid, this.q)) {
      return 'gone';
    }
    if (jet) {
      this.T[i] = T + (env.ambientC - T) * ease.outK;
    }
    // fading out with the distance from the case
    const k = Math.min(1, reach(this.sim.grid, this.q) / this.halo);
    this.flow.fade = 1 - k * k * (3 - 2 * k);
    return this.flow.fade < 0.015 ? 'gone' : 'moved';
  }

  /**
   * A parcel of air that reached an exit (through `wall`, at `q`) goes on outside as a jet (the halo) by its own place, speed and warmth, along the wall's
   * normal with a spread and the drift it had. Its trail goes on through the wall, so the streak leaves the case whole. False when this parcel is not taken
   * (the halo is full).
   */
  private handOver(i: number, wall: number): boolean {
    if (elem(this.held, EXHAUST) >= this.exMax || this.rand() > HALO_TAKE) {
      return false;
    }
    const { axis, a1, a2, sgn } = wallSide(wall),
      e = 3 * i,
      d = this.o,
      p = this.q,
      { u } = this,
      { speed } = this.flow;
    const m = Math.max(1, speed);
    d[axis] = sgn;
    d[a1] = (this.rand() - 0.5) * 2 * SPREAD + (0.35 * u[a1]) / m;
    d[a2] = (this.rand() - 0.5) * 2 * SPREAD + (0.35 * u[a2]) / m;
    const n = Math.hypot(d[0], d[1], d[2]);
    this.aux[e] = d[0] / n;
    this.aux[e + 1] = d[1] / n;
    this.aux[e + 2] = d[2] / n;
    this.at[i] = Math.max(SPEED_MIN, speed);
    this.become(i, EXHAUST);
    this.age[i] = 0;
    this.life[i] = JET_LIFE + this.rand() * JET_LIFE_SPREAD;
    this.tick[i] = 0;
    const h = i * TRAIL * 3;
    this.P.set(p, h);
    this.P[h + axis] = p[axis] + sgn * 6;
    return true;
  }
}
