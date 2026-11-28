// The street's moving traffic (`cars.ts` draws it). Each travel lane is a route straight across the grid, out of the window's sight at both
// ends (behind our own facade, or far off down the road): a car that leaves at the end comes back at the start, behind the last one in. A
// car keeps its distance to the one ahead and stops for a red light, or for an amber one it can stop for (the intelligent driver model).
// Every crossing has its lights; they run a green wave away from us down the avenues. Pure: the routes, the lights' clock, the cars.
// The lanes do not touch, so each steps on its own beat (`STEP`, the beats spread over the lanes, so a draw steps only some of them); a car is
// drawn between its lane's last two steps (`front`), on the curve the step drove it on: its place is a function of the clock.
import { CAR_COLOURS, heading, rng } from './plan';
import { lightAt, routes } from './routes';
import type * as routesTypes from './routes';

export { PERIOD, lightAt } from './routes';
export type { Route } from './routes';

/** The car models (`carModel.ts` builds them): a hatchback, a saloon, an estate, and their lengths (m). */
export const MODELS = [
  { tail: 'hatch', len: 4.1 },
  { tail: 'boot', len: 4.65 },
  { tail: 'estate', len: 4.7 },
] as const;

/**
 * A car on its route: how far along its front is and its speed (at its lane's last step), the speed it wants, its model and paint, whether its
 * brake lights are on, its next stop line; where its front was and its speed at the step before (`was`, `vw`: it is drawn between the two).
 */
export interface Mover {
  route: number;
  s: number;
  v: number;
  v0: number;
  model: number;
  len: number;
  colour: number;
  brake: boolean;
  next: number;
  was: number;
  vw: number;
}

/** A lane's step (s). A car's place between two steps follows the step's own curve, so it needs no finer step to move smoothly. */
export const STEP = 0.5;

/** The driver model: the most it speeds up and the braking it is at ease with (m/s²), the gap it keeps standing (m) and in time (s). */
const ACC = 1.4,
  DEC = 2.6,
  GAP = 2.2,
  HEADWAY = 1.3,
  CALM = 2 * Math.sqrt(ACC * DEC);
/** It brakes for an amber light only if it can at this (m/s²); a red one it runs only if it cannot stop at this. */
const AMBER_DEC = 3.4,
  HARD = 7;
/** How far ahead a car heeds a light (m). */
const SIGHT = 160;

/** Which of `MODELS` a draw `q` (0 to 1) picks. */
function modelOf(q: number): 0 | 1 | 2 {
  if (q < 0.45) {
    return 0;
  }
  return q < 0.75 ? 1 : 2;
}

/** Whether a car that needs `need` (m/s²) to stop at a light stops for it. */
function halts(light: routesTypes.Light, need: number): boolean {
  if (light === 'stop') {
    return need < HARD;
  }
  return light === 'amber' && need < AMBER_DEC;
}

/** A car's acceleration toward the speed it wants with a gap ahead, closing at dv. */
function idm({ v, v0 }: Mover, gap: number, dv: number): number {
  const want = GAP + Math.max(0, v * HEADWAY + (v * dv) / CALM),
    r = v / v0,
    q = want / Math.max(gap, 0.05);
  return ACC * (1 - r * r * r * r - q * q);
}

/** The front car out past the end comes in again behind the last one (and stands there until its next step: it is out of sight). */
function reenter(lane: Mover[], rt: routesTypes.Route): void {
  const [front] = lane;
  if (front && front.s - front.len > rt.len) {
    lane.shift();
    const last = lane.at(-1);
    const s = last ? Math.min(0, last.s - last.len - GAP - front.v0 * HEADWAY * 1.5) : 0;
    const v = last ? Math.min(front.v0, last.v + 2) : front.v0;
    Object.assign(front, { s, was: s, v, vw: v, next: 0 });
    lane.push(front);
  }
}

/** A lane as a step sees it: its route, and the light of a stop line. */
interface Road {
  rt: routesTypes.Route;
  lightFor: (next: number, st: routesTypes.Stop) => routesTypes.Light;
}

/** Move a car on by one step, behind the car ahead and the lights of its next stop line. */
function driveCar(c: Mover, ahead: Mover | null, { rt, lightFor }: Road): void {
  c.was = c.s;
  c.vw = c.v;
  let a = ahead ? idm(c, ahead.s - ahead.len - c.s, c.v - ahead.v) : idm(c, 1e4, 0);
  const st = rt.stops[c.next];
  if (st && st.s - c.s < SIGHT) {
    const light = lightFor(c.next, st);
    const gap = st.s - c.s,
      need = (c.v * c.v) / (2 * Math.max(gap, 0.05));
    if (halts(light, need)) {
      a = Math.min(a, idm(c, gap + GAP - 0.4, c.v));
    }
  }
  const v = Math.max(0, c.v + a * STEP),
    room = ahead ? ahead.s - ahead.len - 0.4 : Infinity;
  let s = c.s + ((c.v + v) / 2) * STEP;
  // (never into the car ahead: up to its tail at most, at its speed)
  if (ahead && s > room) {
    s = Math.max(c.s, room);
    c.v = Math.min(v, ahead.v);
  } else {
    c.v = v;
  }
  c.s = s;
  c.brake = a < -0.5 || c.v < 0.3;
  while ((rt.stops[c.next]?.s ?? Infinity) < c.s) {
    c.next++;
  }
}

/** The first of a route's stop lines not behind `s`. */
function nextStop(rt: routesTypes.Route, s: number): number {
  let n = 0;
  while ((rt.stops[n]?.s ?? Infinity) < s) {
    n++;
  }
  return n;
}

export class Traffic {
  readonly routes = routes();
  readonly cars: Mover[] = [];
  /** Each route's cars, the front one first (by `s`, falling). */
  readonly lanes: readonly Mover[][];
  /** Each lane's clock: the time (s) of its last step, ahead of `t` by less than a step. */
  private ats: Float64Array;
  /** The lights' clock (s), and the time the cars are drawn at. */
  t = 0;

  constructor(seed = 41) {
    const r = rng(seed);
    this.lanes = this.routes.map((rt, ri) => {
      const lane: Mover[] = [];
      // spread over the route, front first, a gap that ranges from close to wide
      for (let s = rt.len - r() * 30; s > 0;) {
        const model = modelOf(r()),
          { len } = MODELS[model],
          v0 = rt.v0 * (0.85 + r() * 0.3);
        lane.push({
          route: ri,
          s,
          v: v0,
          v0,
          model,
          len,
          colour: Math.floor(r() * CAR_COLOURS.length),
          brake: false,
          next: 0,
          was: s,
          vw: v0,
        });
        s -= len + GAP + v0 * HEADWAY * (1 + r() * 3.5);
      }
      for (const c of lane) {
        c.next = nextStop(rt, c.s);
      }
      this.cars.push(...lane);
      return lane;
    });
    // each lane on its own beat, the beats spread over a step (by the golden ratio, so neighbouring lanes are far apart)
    this.ats = Float64Array.from(this.lanes, (_, ri) => -((ri * 0.618034) % 1) * STEP);
    // let the traffic settle into the lights' rhythm
    this.step(60);
  }

  /** Move the clock on by dt (s): each lane steps on (`STEP`) until its own clock has reached it. */
  step(dt: number): void {
    this.t += dt;
    for (let ri = 0; ri < this.lanes.length; ri++) {
      while (this.clockOf(ri) < this.t) {
        this.stepLane(ri);
      }
    }
  }

  /** A lane's clock (s). */
  private clockOf(ri: number): number {
    return this.ats[ri] ?? Number.NaN;
  }

  /** Move a lane's cars on by one step, to its clock's next beat (the lights as they are then). */
  private stepLane(ri: number): void {
    const lane = this.lanes[ri],
      rt = this.routes[ri],
      t = this.clockOf(ri) + STEP;
    if (!lane || !rt) {
      throw new RangeError(`no lane ${ri}`);
    }
    this.ats[ri] = t;
    // (a stop line's light is the same for every car behind it: the cars come front first, so their next stop lines only fall)
    let lit = -1,
      light: routesTypes.Light = 'go';
    const lightFor = (next: number, st: routesTypes.Stop): routesTypes.Light => {
      if (lit !== next) {
        lit = next;
        light = lightAt([st.i, st.j], t, st.av);
      }
      return light;
    };
    let ahead: Mover | null = null;
    for (const c of lane) {
      driveCar(c, ahead, { rt, lightFor });
      ahead = c;
    }
    reenter(lane, rt);
  }

  /** How far through its last step a lane is drawn at the clock (0 to 1). */
  phase(ri: number): number {
    return Math.min(1, Math.max(0, 1 - (this.clockOf(ri) - this.t) / STEP));
  }

  /**
   * Where a car's front is drawn through `f` of its lane's last step (`phase`): on the curve the step drove it on, its speed going from `vw`
   * to `v`. A car the one ahead stopped short (or one that came in again at the start) goes straight from `was` to `s`: the curve would run
   * past its end and back.
   */
  // oxlint-disable-next-line class-methods-use-this -- a car's place is asked of its traffic, as its pose is
  front(c: Mover, f: number): number {
    if (Math.abs(c.s - c.was - ((c.vw + c.v) / 2) * STEP) > 1e-6) {
      return c.was + (c.s - c.was) * f;
    }
    const tau = f * STEP;
    return c.was + c.vw * tau + ((c.v - c.vw) * tau * tau) / (2 * STEP);
  }

  /** Where a car is drawn at the clock: its middle (x, z) and its turn about y. */
  pose(c: Mover): { x: number; z: number; rot: number } {
    const rt = this.routes[c.route];
    if (!rt) {
      throw new RangeError(`no route ${c.route}`);
    }
    const m = this.front(c, this.phase(c.route)) - c.len / 2;
    return { x: rt.x + rt.dx * m, z: rt.z + rt.dz * m, rot: heading(rt.dx, rt.dz) };
  }
}
