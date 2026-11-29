// A cable's curves (rope.ts): the vector maths, the Hermite curve along the plug directions, the curve a rope starts from, and lengths.
import type { RopeEnd, RopeSpec, V3 } from './ropetypes';

export const add = (x: V3, y: V3): V3 => [x[0] + y[0], x[1] + y[1], x[2] + y[2]];
export const mul = (x: V3, k: number): V3 => [x[0] * k, x[1] * k, x[2] * k];
export const dist = (x: V3, y: V3): number => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);

/** The length of a polyline. */
export const lengthOf = (pts: readonly V3[]): number => {
  let sum = 0,
    last: V3 | undefined;
  for (const q of pts) {
    if (last) {
      sum += dist(q, last);
    }
    last = q;
  }
  return sum;
};

/** The point at `t` on the Hermite curve that leaves `a` along `da` and comes into `b` against `db` (each handle `k` long). */
function hermite({ a, da, b, db }: { a: V3; da: V3; b: V3; db: V3 }, k: number, t: number): V3 {
  const h00 = 2 * t ** 3 - 3 * t ** 2 + 1,
    h10 = t ** 3 - 2 * t ** 2 + t,
    h01 = -2 * t ** 3 + 3 * t ** 2,
    h11 = t ** 3 - t ** 2;
  const on = (j: 0 | 1 | 2): number => h00 * a[j] + h10 * da[j] * k + h01 * b[j] - h11 * db[j] * k;
  return [on(0), on(1), on(2)];
}

/**
 * The length a routed cable needs between two ends: the straight `lead` out of each plug and the smooth curve between the leads' ends (the
 * Hermite curve a rope starts from, its handles `handle` gaps long). A cable this long runs in clean arcs; more slack has to fold somewhere.
 */
export function naturalLength(
  a: RopeEnd,
  b: RopeEnd,
  { handle = 1, lead = 0, steps = 64 }: { handle?: number; lead?: number; steps?: number } = {},
): number {
  const pa = add(a.at, mul(a.dir, lead)),
    pb = add(b.at, mul(b.dir, lead)),
    k = dist(pa, pb) * handle;
  let len = 2 * lead,
    last = pa;
  for (let i = 1; i <= steps; i++) {
    const q = hermite({ a: pa, da: a.dir, b: pb, db: b.dir }, k, i / steps);
    len += dist(last, q);
    last = q;
  }
  return len;
}

/** A rope's points before its first step: how many, the cable's length, its straight lead out of each plug, and which way is down. */
interface Start {
  n: number;
  length: number;
  lead: number;
  down: V3;
}

/** Point `i` between two plugs: each end, its lead, then the smooth curve between the leads' ends. */
function between(s: RopeSpec & { b: RopeEnd }, { n, length, lead }: Start): (i: number) => V3 {
  const { a, b } = s,
    pa = add(a.at, mul(a.dir, lead)),
    pb = add(b.at, mul(b.dir, lead)),
    gap = dist(pa, pb),
    k = s.handle === undefined ? Math.max(gap, length * 0.5) : gap * s.handle;
  return (i) => {
    if (i === 0) {
      return a.at;
    }
    return i === n - 1 ? b.at : hermite({ a: pa, da: a.dir, b: pb, db: b.dir }, k, (i - 1) / (n - 3));
  };
}

/** Point `i` of a cable with a free end: straight out of the plug, then down. */
function hanging({ at, dir }: RopeEnd, { n, length, lead, down }: Start): (i: number) => V3 {
  return (i) => {
    const t = i / (n - 1),
      out = Math.min(t * length, lead * 2),
      fall = Math.max(0, t * length - lead * 2);
    const on = (j: 0 | 1 | 2): number => at[j] + dir[j] * out + down[j] * fall;
    return [on(0), on(1), on(2)];
  };
}

/**
 * The curve the rope of `s` starts from, as flat x, y, z: the points of `from` (a cable already hanging, `n` of them), else a smooth curve
 * between the leads' ends (a Hermite curve along the plug directions), or straight out and down from a free end.
 */
export function startCurve(s: RopeSpec, at: Start, from?: readonly V3[]): Float64Array {
  const { b } = s;
  const curve = (): ((i: number) => V3) => (b ? between({ ...s, b }, at) : hanging(s.a, at));
  const point = from?.length === at.n ? (i: number) => from[i] : curve();
  const p = new Float64Array(at.n * 3);
  for (let i = 0; i < at.n; i++) {
    p.set(point(i) ?? [], i * 3);
  }
  return p;
}
