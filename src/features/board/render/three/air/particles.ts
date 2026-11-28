// The air's particles (docs/render/air.md): small parcels of air that ride the flow of the grid (build.ts) and carry heat. They are born where air
// comes in (an intake fan, a vent), pushed round the parts (the parts' boxes stop them: they slide along a face), heated where they pass a hot part
// (each part's coefficient from the sim, scaled by how fast the air runs over it), lifted by their own warmth, and gone where air leaves. The air that
// leaves goes on outside the case as a jet, and room air is drawn in toward each intake: the halo, drawn fading out with the distance from the case.
// The coolant of a liquid loop is not here: it is drawn as a liquid (water.ts). Structure of arrays, no allocation per step. Pure TS.
import { elem } from './elem';
import { AirFlight, easing } from './flight';
import {
  AIR,
  EXHAUST,
  HALO_ALPHA,
  INTAKE,
  STRETCH_MAX,
  STRETCH_MIN,
  STRETCH_S,
  TIME_SCALE,
  TRAIL,
  TRAIL_WAIT,
} from './partConst';
import type * as plan from './plan';
import type { AirEnv } from './spawns';

export { AIR, EXHAUST, INTAKE, TRAIL } from './partConst';
export type { AirEnv } from './spawns';

export class AirParticles extends AirFlight {
  /** The parts that heat the air. Their boxes are cut into the grid once (when the set or the boxes change); their temperatures and coefficients are read every time. */
  setParts(parts: readonly plan.AirPart[]): void {
    this.parts.set(parts);
  }

  /** Fill the case with air as it flows now. */
  fill(ambientC: number): void {
    this.drop(AIR);
    this.drop(EXHAUST);
    this.drop(INTAKE);
    if (this.sim.inflow <= 0) {
      return;
    }
    for (let n = 0; n < this.target; n++) {
      this.spawnAnywhere(ambientC);
    }
  }

  /** Move every particle by `env.dt` seconds of game time (shown `TIME_SCALE` slower). */
  step(env: AirEnv): void {
    const { dt } = env;
    if (dt <= 0) {
      return;
    }
    const { ease } = this;
    easing(dt, ease);
    for (let i = 0; i < this.count; i++) {
      this.age[i] = elem(this.age, i) + dt;
      if (elem(this.age, i) > elem(this.life, i)) {
        this.remove(i--);
        continue;
      }
      const fate = this.fly(i, env, ease);
      if (fate === 'gone') {
        this.remove(i--);
        continue;
      }
      if (fate === 'moved') {
        this.trail(i, dt);
        this.A[i] = this.brightness(i);
      }
    }
    this.births(env);
  }

  /** The head goes to where the particle flew, and the trail follows. */
  private trail(i: number, dt: number): void {
    const { P, q } = this,
      h = i * TRAIL * 3;
    P.set(q, h);
    // the trail: the past moves on after the head has gone a stretch (or a while has passed)
    this.tick[i] = elem(this.tick, i) + dt;
    const stretch = Math.max(STRETCH_MIN, Math.min(STRETCH_MAX, this.flow.speed * TIME_SCALE * STRETCH_S)),
      ex = q[0] - elem(P, h + 3),
      ey = q[1] - elem(P, h + 4),
      ez = q[2] - elem(P, h + 5);
    if (ex * ex + ey * ey + ez * ez >= stretch * stretch || elem(this.tick, i) >= TRAIL_WAIT) {
      this.tick[i] = 0;
      P.copyWithin(h + 6, h + 3, h + 3 * (TRAIL - 1));
      P.set(q, h + 3);
    }
  }

  /** The fade: in at birth, out at the end; slow air is dimmer than fast. */
  private brightness(i: number): number {
    const a = elem(this.age, i),
      l = elem(this.life, i),
      kind = this.K[i],
      bright = Math.min(1, 0.45 + this.flow.speed / 4500);
    if (kind === AIR) {
      return Math.min(1, a / 0.5) * Math.min(1, (l - a) / Math.max(0.5, 0.25 * l)) * bright;
    }
    const born = kind === INTAKE ? Math.min(1, a / 0.5) : 1;
    return this.flow.fade * born * Math.min(1, (l - a) / 0.6) * bright * HALO_ALPHA;
  }
}
