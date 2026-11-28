// Where the air's particles are born: at the inlets, in a warm part's own air, anywhere in the case (to fill it) and out in the room by an intake.
import type { AirSim } from './build';
import { inSolid, wallSide } from './collide';
import { elem } from './elem';
import type { V3 } from './grid';
import * as partHeat from './partHeat';
import {
  AIR,
  CONE_COS,
  HALO_IN,
  HALO_K,
  HALO_MAX,
  HALO_MIN,
  HALO_SHARE,
  INTAKE,
  SINK_LIFE,
  SPEED_MIN,
  WARM_EXTRA,
  WARM_MAX_RATE,
  WARM_MIN_K,
  WARM_START,
  WARM_W,
} from './partConst';
import { ParticlePool } from './pool';

export interface AirEnv {
  /** Seconds since the last step; 0 holds everything still (the game is paused). */
  dt: number;
  ambientC: number;
  /** The case air's mean temperature: a warm parcel mixes toward it. */
  mixC: number;
}

/** Where a birth comes from: the case's inlets, the room by an intake, or a warm part's own air. */
type Source = 'inlet' | 'intake' | partHeat.PartRt;

export class AirSpawns extends ParticlePool {
  /** The halo's pool, the most of it drawn in, and the most jets. */
  readonly haloMax: number;
  private readonly inMax: number;
  protected readonly exMax: number;
  /** How far from the case the halo reaches, units. */
  readonly halo: number;
  protected readonly parts: partHeat.PartHeat;
  private acc = 0;
  private accIn = 0;
  protected readonly q: V3 = [0, 0, 0];
  protected readonly o: V3 = [0, 0, 0];
  protected readonly u: V3 = [0, 0, 0];
  /** Where the particle being born goes. */
  private readonly cradle: V3 = [0, 0, 0];

  /** `target`: how many air parcels the case holds. */
  constructor(
    readonly sim: AirSim,
    public target: number,
    seed = 1,
  ) {
    super(target + WARM_EXTRA + Math.round(target * HALO_SHARE) + 10, seed);
    this.haloMax = Math.round(target * HALO_SHARE);
    this.inMax = Math.round(this.haloMax * HALO_IN);
    this.exMax = this.haloMax - this.inMax;
    const g = sim.grid;
    this.halo = Math.min(
      HALO_MAX,
      Math.max(HALO_MIN, HALO_K * Math.max(g.max[0] - g.min[0], g.max[1] - g.min[1], g.max[2] - g.min[2])),
    );
    this.parts = new partHeat.PartHeat(g);
  }

  /** A particle of air where the air comes in, with the room's temperature. */
  private spawnAir(ambientC: number): boolean {
    const hit = this.sim.inlet(this.rand());
    if (!hit) {
      return false;
    }
    const g = this.sim.grid,
      c = g.centre(hit.c, this.o),
      { axis, sgn } = wallSide(hit.wall);
    const p = this.cradle;
    p[0] = c[0] + (this.rand() - 0.5) * g.h[0];
    p[1] = c[1] + (this.rand() - 0.5) * g.h[1];
    p[2] = c[2] + (this.rand() - 0.5) * g.h[2];
    // (just inside the wall it comes through)
    const ha = g.h[axis];
    p[axis] =
      sgn > 0 ? g.max[axis] - 0.1 * ha - this.rand() * 0.4 * ha : g.min[axis] + 0.1 * ha + this.rand() * 0.4 * ha;
    if (inSolid(g, p)) {
      return false;
    }
    const i = this.slot(AIR, 9 + this.rand() * 7, ambientC);
    if (i < 0) {
      return false;
    }
    this.put(i, p);
    return true;
  }

  /** A parcel that has just taken a part's heat: born in the part's own air (its fins, or the shell round it) at `WARM_START` of the way to the part's warmth. */
  private spawnWarm(p: partHeat.PartRt, ambientC: number): boolean {
    const at = this.cradle;
    at[0] = p.lo[0] + this.rand() * (p.hi[0] - p.lo[0]);
    at[1] = p.lo[1] + this.rand() * (p.hi[1] - p.lo[1]);
    at[2] = p.lo[2] + this.rand() * (p.hi[2] - p.lo[2]);
    // (outside the grid counts as solid)
    if (inSolid(this.sim.grid, at)) {
      return false;
    }
    const i = this.slot(
      AIR,
      9 + this.rand() * 7,
      ambientC + WARM_START * (0.6 + 0.4 * this.rand()) * (p.tempC - ambientC),
    );
    if (i < 0) {
      return false;
    }
    this.put(i, at);
    return true;
  }

  /** A particle at a random place in the case's air, at a random age: the case is full when the view opens. */
  protected spawnAnywhere(ambientC: number): boolean {
    const g = this.sim.grid;
    for (let tries = 0; tries < 12; tries++) {
      const c = Math.floor(this.rand() * g.cells);
      if (g.solid(c)) {
        continue;
      }
      const m = g.centre(c, this.o),
        at = this.cradle;
      at[0] = m[0] + (this.rand() - 0.5) * g.h[0];
      at[1] = m[1] + (this.rand() - 0.5) * g.h[1];
      at[2] = m[2] + (this.rand() - 0.5) * g.h[2];
      if (inSolid(g, at)) {
        continue;
      }
      const i = this.slot(AIR, 9 + this.rand() * 7, ambientC);
      if (i < 0) {
        return false;
      }
      this.put(i, at);
      this.age[i] = this.rand() * elem(this.life, i) * 0.8;
      return true;
    }
    return false;
  }

  /** Room air a way off an intake, drawn toward it: the halo. It starts in a cone before the opening it comes to, at a distance the halo reaches. */
  protected spawnIntake(ambientC: number): boolean {
    if (elem(this.held, INTAKE) >= this.inMax) {
      return false;
    }
    const hit = this.sim.inlet(this.rand());
    if (!hit) {
      return false;
    }
    const g = this.sim.grid,
      c = g.centre(hit.c, this.o),
      { axis, a1, a2, sgn } = wallSide(hit.wall);
    // the point on the wall it is drawn to
    c[axis] = sgn > 0 ? g.max[axis] : g.min[axis];
    this.sim.field.sample(c, this.u);
    const speed = Math.max(SPEED_MIN, Math.hypot(this.u[0], this.u[1], this.u[2]));
    // a place in the cone before it, nearer the wall than the halo's edge
    const cosT = 1 - this.rand() * (1 - CONE_COS),
      sinT = Math.sqrt(1 - cosT * cosT),
      ph = this.rand() * 2 * Math.PI;
    const out = (this.halo * (0.12 + 0.68 * this.rand())) / cosT;
    const i = this.slot(INTAKE, SINK_LIFE, ambientC);
    if (i < 0) {
      return false;
    }
    this.aux.set(c, 3 * i);
    this.at[i] = speed;
    const d = this.q;
    d[axis] = sgn * cosT;
    d[a1] = sinT * Math.cos(ph);
    d[a2] = sinT * Math.sin(ph);
    const p = this.cradle;
    p[0] = c[0] + d[0] * out;
    p[1] = c[1] + d[1] * out;
    p[2] = c[2] + d[2] * out;
    this.put(i, p);
    return true;
  }

  /** One birth from a source. False when it did not take. */
  private born(from: Source, ambientC: number): boolean {
    if (from === 'inlet') {
      return this.spawnAir(ambientC);
    }
    return from === 'intake' ? this.spawnIntake(ambientC) : this.spawnWarm(from, ambientC);
  }

  /** Try for `n` births: at most 3 tries (4 in a part's air) for each one still wanted. */
  private retry(n: number, from: Source, ambientC: number): void {
    const per = typeof from === 'string' ? 3 : 4;
    let left = n;
    for (let tries = 0; left > 0 && tries < left * per; tries++) {
      if (this.born(from, ambientC)) {
        left--;
      }
    }
  }

  protected births(env: AirEnv): void {
    if (this.sim.inflow <= 0) {
      return;
    }
    const slice = Math.min(0.1, env.dt);
    // a steady count: what has left or aged is replaced within a moment or two
    this.acc += Math.max(0, this.target - elem(this.held, AIR)) * slice * 2.5;
    const n = Math.floor(this.acc);
    this.acc -= n;
    this.retry(n, 'inlet', env.ambientC);
    this.plumes(env.ambientC, slice);
    // the halo's draw-in: room air toward the intakes, by the same shares
    this.accIn += Math.max(0, this.inMax - elem(this.held, INTAKE)) * slice * 1.5;
    const m = Math.floor(this.accIn);
    this.accIn -= m;
    this.retry(m, 'intake', env.ambientC);
  }

  /** A part warmer than the room sheds warm air at the rate of the heat it gives (a plume to follow), up to a share of the pool. */
  private plumes(ambientC: number, slice: number): void {
    let next = 0;
    for (const p of this.parts.list) {
      const k = next++,
        dT = p.tempC - ambientC;
      if (dT < WARM_MIN_K || p.ua <= 0 || elem(this.held, AIR) >= this.target + WARM_EXTRA) {
        continue;
      }
      const w = this.parts.due(k, Math.min(WARM_MAX_RATE, (p.ua * dT) / WARM_W) * slice);
      this.retry(w, p, ambientC);
    }
  }
}
