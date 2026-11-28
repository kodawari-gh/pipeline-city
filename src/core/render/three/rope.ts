// A cable that hangs (docs/render/three.md): a chain of points settled by Verlet steps under gravity, its segments held at
// their length, its bends eased by a stiffness, kept out of the boxes and off the planes it lies on. Each end leaves its plug straight (two points
// pinned along the plug's direction); an end left free hangs, its plug where it falls. Pure maths, no Three: the same inputs give the same curve.

import { must } from '../must';
import { num } from './cloth/num';
import { add, dist, mul, startCurve } from './ropecurve';
import { pinDown, relax } from './ropesolve';
import type * as solve from './ropesolve';
import type { Plane, RopeEnd, RopeSpec, Solid, V3 } from './ropetypes';

export { dist, lengthOf, naturalLength } from './ropecurve';
export type { Plane, RopeEnd, RopeSpec, Solid, V3 } from './ropetypes';

/** The steps `hang` takes. */
const ITER = 420;

/** The cables settled lately, by their spec: a rebuild hangs again only the ones whose ends or surroundings changed. */
const SETTLED = new Map<string, V3[]>();
const SETTLED_MAX = 400;

/** The settled cable, from `a` to `b` (or to its free end). */
export function hang(s: RopeSpec): V3[] {
  const key = JSON.stringify(s);
  let p = SETTLED.get(key);
  if (p) {
    SETTLED.delete(key);
  } else {
    p = settle(s);
  }
  SETTLED.set(key, p);
  if (SETTLED.size > SETTLED_MAX) {
    SETTLED.delete(must(SETTLED.keys().next().value, 'settled cable'));
  }
  return p.map(([x, y, z]): V3 => [x, y, z]);
}

/**
 * A cable's Verlet chain (`hang`), on flat arrays: the points' x, y, z in turn. `hang` steps one to rest; a held cable keeps one and steps
 * it a few times a frame while its ends move (`setEnds`). A box farther than the cable can reach is left out.
 */
export class Rope {
  readonly n: number;
  /** The cable's length (between its end points, along the chain). */
  length: number;
  /** The points, now and a step before, and the radius (ropesolve.ts). */
  private readonly chain: solve.Chain;
  private pins: solve.Pin[] = [];
  private rest: number[] = [];
  private seg: number;
  private readonly lead: number;
  private readonly stiff: number;
  private readonly bend: number;
  private readonly sag: number;
  private readonly down: V3;
  private g: V3 = [0, 0, 0];
  private readonly planes: Plane[];
  /** Every box, and the ones within reach (`reachable`). */
  private readonly all: Solid[];
  private solids: Solid[];
  private readonly live: boolean;
  private rest2 = 0;
  /** Steps since the ends last moved, and whether the points have come to rest since. */
  private age = 0;
  private rested = false;

  /**
   * The rope of `s`, from its start curve or from `start` (n points, a cable already hanging). A `live` rope keeps every box within its length
   * of `a`, since its other end will move (and again at each new end).
   */
  constructor(s: RopeSpec, o: { live?: boolean; start?: readonly V3[] } = {}) {
    this.n = Math.max(6, s.n ?? 28);
    this.stiff = Math.min(1, Math.max(0, s.stiff ?? 0.3));
    const { n } = this,
      { a, b } = s,
      chord = b ? dist(a.at, b.at) : 0;
    this.length = Math.max(s.length, chord * 1.0005, 1);
    this.seg = this.length / (n - 1);
    this.sag = s.sag ?? 1;
    this.down = s.down ?? [0, -1, 0];
    this.lead = Math.min(s.lead ?? this.seg, this.length * 0.3);
    const p = startCurve(s, { n, length: this.length, lead: this.lead, down: this.down }, o.start);
    this.chain = {
      n,
      p,
      prev: new Float64Array(p),
      kb: new Float64Array(n * 3),
      pinned: new Uint8Array(n),
      r: s.r ?? 0,
    };
    this.weigh();
    // the bend limit: no joint turns more than `maxTurn` (a cable bends round, it never folds), held as a least distance between every other point
    this.bend = Math.cos((0.45 + (1 - this.stiff) * 0.55) / 2);
    // the cable stays within its length of its ends: a box out of that reach (with a margin for the first swings) is never met
    this.live = Boolean(o.live);
    this.all = s.solids ?? [];
    this.solids =
      b && !this.live ? this.reachable(mul(add(a.at, b.at), 0.5), this.length / 2) : this.reachable(a.at, this.length);
    this.planes = s.planes ?? [];
    this.setEnds(a, b);
  }

  /** The boxes a cable `reach` long from `c` can meet (with a margin for the first swings). */
  private reachable(c: V3, reach: number): Solid[] {
    const { r } = this.chain,
      k = reach * 1.25 + r;
    return this.all.filter((x) =>
      ([0, 1, 2] as const).every((j) => x.min[j] - r < c[j] + k && x.max[j] + r > c[j] - k),
    );
  }

  /** Each free segment's length: its share of what the straight leads out of the plugs leave of the length (the leads are part of it). */
  private share(): void {
    const { n, length } = this,
      { pinned } = this.chain,
      held = (i: number): boolean => pinned[i] === 1 && pinned[i + 1] === 1;
    let fixed = 0,
      free = 0;
    for (let i = 0; i + 1 < n; i++) {
      if (held(i)) {
        fixed += this.rest[i] ?? 0;
      } else {
        free++;
      }
    }
    this.seg = Math.max(length - fixed, length * 0.2) / free;
    this.rest = this.rest.map((x, i) => (held(i) ? x : this.seg));
    this.weigh();
  }

  /** Gravity per step and the rest threshold, from the segment's length. */
  private weigh() {
    const w = this.seg * 0.012 * this.sag,
      d = this.down;
    this.g = [d[0] * w, d[1] * w, d[2] * w];
    this.rest2 = (this.seg * 1e-4) ** 2;
  }

  /** Move the ends (each leaves straight along its direction); `b` null lets that end go free. */
  setEnds(a: RopeEnd, b: RopeEnd | null): void {
    const { n, lead } = this,
      { pinned } = this.chain;
    const pins: solve.Pin[] = [
      [0, a.at],
      [1, add(a.at, mul(a.dir, lead))],
    ];
    if (b) {
      pins.push([n - 1, b.at], [n - 2, add(b.at, mul(b.dir, lead))]);
    }
    const moved =
      pins.length !== this.pins.length ||
      pins.some(([i, q], k) => {
        const [j, was] = must(this.pins[k], 'pin');
        return j !== i || dist(q, was) > 1e-9;
      });
    if (!moved) {
      return;
    }
    pinned.fill(0);
    for (const [i] of pins) {
      pinned[i] = 1;
    }
    this.pins = pins;
    const held = (i: number): V3 =>
      must(
        pins.find(([j]) => j === i),
        'pin',
      )[1];
    this.rest = Array.from({ length: n - 1 }, (_, i) =>
      pinned[i] === 1 && pinned[i + 1] === 1 ? dist(held(i), held(i + 1)) : 0,
    );
    this.share();
    if (this.live) {
      this.solids = this.reachable(a.at, this.length);
    }
    this.age = 0;
    this.rested = false;
    pinDown(this.chain, this.pins);
  }

  /** Have the points come to rest since the ends last moved? */
  get resting(): boolean {
    return this.rested;
  }

  /** Up to `k` steps (none once at rest). Returns whether it is at rest. */
  step(k = 1): boolean {
    const { n } = this,
      { p, prev, pinned } = this.chain,
      [gx, gy, gz] = this.g;
    for (let s = 0; s < k && !this.rested; s++) {
      // move: the velocity (damped) and gravity
      let still = true;
      for (let i = 0; i < n; i++) {
        if (pinned[i] === 1) {
          continue;
        }
        const o = i * 3,
          x = num(p, o),
          y = num(p, o + 1),
          z = num(p, o + 2),
          vx = x - num(prev, o),
          vy = y - num(prev, o + 1),
          vz = z - num(prev, o + 2);
        if (vx * vx + vy * vy + vz * vz > this.rest2) {
          still = false;
        }
        prev[o] = x;
        prev[o + 1] = y;
        prev[o + 2] = z;
        p[o] = x + vx * 0.96 + gx;
        p[o + 1] = y + vy * 0.96 + gy;
        p[o + 2] = z + vz * 0.96 + gz;
      }
      // at rest: what is left of the steps would move no point by a ten-thousandth of a segment
      if (still && this.age > 40) {
        this.rested = true;
        break;
      }
      this.age++;
      this.constrain();
    }
    return this.rested;
  }

  /** The points, from `a`. */
  points(): V3[] {
    const { p } = this.chain;
    return Array.from({ length: this.n }, (_, i) => pointAt(p, i));
  }

  /** The last point and the way the cable runs into it (a free end's plug hangs along it). */
  tip(): { at: V3; dir: V3 } {
    const { n } = this,
      { p } = this.chain,
      at = pointAt(p, n - 1),
      [x, y, z] = pointAt(p, n - 2),
      d: V3 = [at[0] - x, at[1] - y, at[2] - z],
      l = Math.hypot(...d) || 1;
    return { at, dir: [d[0] / l, d[1] / l, d[2] / l] };
  }

  /** The constraints (`relax`), on the chain as it is held now. */
  private constrain(): void {
    const { rest, seg, stiff, bend, pins, planes, solids } = this;
    relax(this.chain, { rest, seg, stiff, bend, pins, planes, solids });
  }
}

/** The Verlet steps (`hang`): a rope stepped until its points come to rest. */
function settle(s: RopeSpec): V3[] {
  const rope = new Rope(s);
  rope.step(ITER);
  return rope.points();
}

/** The point `i` of the flat array `p`. */
function pointAt(p: Float64Array, i: number): V3 {
  return [num(p, i * 3), num(p, i * 3 + 1), num(p, i * 3 + 2)];
}
