// The constraints of a rope's Verlet chain (rope.ts `Rope`), on flat arrays: the points' x, y, z in turn. Pure maths, no Three.
import type { Plane, Solid, V3 } from './ropetypes';

/** The constraint passes per step, and how far a step of stiffness 1 moves a point down the bending's slope (under 1/8, or it rings). */
const PASSES = 10,
  BEND = 0.1;

/** A rope's chain: its points now and a step before, the points held on pins, and its radius. */
export interface Chain {
  readonly n: number;
  readonly p: Float64Array;
  readonly prev: Float64Array;
  /** Each point's turn (`easeBends`), a scratch buffer. */
  readonly kb: Float64Array;
  readonly pinned: Uint8Array;
  readonly r: number;
}

/** A pinned point: its index and where it is held. */
export type Pin = [number, V3];

/** What holds the chain in a step: its segments' lengths (`seg` the free ones'), the bending, the pins, and what it keeps off. */
export interface Hold {
  rest: readonly number[];
  seg: number;
  stiff: number;
  bend: number;
  pins: readonly Pin[];
  planes: readonly Plane[];
  solids: readonly Solid[];
}

/** `a[i]`, on the chain's own arrays only (one array kind keeps the reads fast). */
const read = (a: Float64Array, i: number): number => a[i] ?? 0;
const bump = (a: Float64Array, i: number, d: number): void => {
  a[i] = read(a, i) + d;
};
/** A point's weight in a constraint: a pinned one does not move. */
const weight = (pinned: Uint8Array, i: number): number => (pinned[i] === 1 ? 0 : 1);
/** The length of (x, y, z), never 0. From its square: `Math.hypot` is far slower, and this runs for every segment of every pass. */
const span = (x: number, y: number, z: number): number => {
  const sq = x * x + y * y + z * z;
  return Math.sqrt(sq) || 1e-6;
};

/**
 * The stiffness: each inner point moved down the slope of the cable's bending (the summed squared turn k = p[i-1] - 2p[i] + p[i+1] at each
 * point). It spreads a bend into an even arc (an easing toward the neighbours' middle pulls the cable straight and folds its slack into one
 * tight hook, and it fights the lengths: on a live rope that shakes a stiff bundle).
 */
function easeBends({ n, p, kb, pinned }: Chain, stiff: number): void {
  for (let o = 3; o + 3 < n * 3; o++) {
    kb[o] = read(p, o - 3) - 2 * read(p, o) + read(p, o + 3);
  }
  const c = stiff * BEND;
  for (let i = 1; i + 1 < n; i++) {
    if (pinned[i] === 1) {
      continue;
    }
    for (let j = 0; j < 3; j++) {
      const o = i * 3 + j;
      const slope = (i > 1 ? read(kb, o - 3) : 0) - 2 * read(kb, o) + (i + 2 < n ? read(kb, o + 3) : 0);
      bump(p, o, -(slope * c));
    }
  }
}

/** The bend limit: no joint turns more than `bend` allows (a cable bends round, it never folds), as a least distance two points apart. */
function limitBends({ n, p, pinned }: Chain, { rest, bend }: Hold): void {
  for (let i = 0; i + 2 < n; i++) {
    const o = i * 3,
      q = o + 6,
      dx = read(p, q) - read(p, o),
      dy = read(p, q + 1) - read(p, o + 1),
      dz = read(p, q + 2) - read(p, o + 2);
    const l = span(dx, dy, dz),
      least = ((rest[i] ?? 0) + (rest[i + 1] ?? 0)) * bend;
    if (l >= least) {
      continue;
    }
    const wa = weight(pinned, i),
      wc = weight(pinned, i + 2),
      w = wa + wc;
    if (w === 0) {
      continue;
    }
    const f = (l - least) / l,
      fa = (f * wa) / w,
      fc = (f * wc) / w;
    bump(p, o, dx * fa);
    bump(p, o + 1, dy * fa);
    bump(p, o + 2, dz * fa);
    bump(p, q, -(dx * fc));
    bump(p, q + 1, -(dy * fc));
    bump(p, q + 2, -(dz * fc));
  }
}

/** Segment `i` back to the length `seg`, each free end taking its share. */
function stretch({ p, pinned }: Chain, i: number, seg: number): void {
  const o = i * 3,
    q = o + 3,
    dx = read(p, q) - read(p, o),
    dy = read(p, q + 1) - read(p, o + 1),
    dz = read(p, q + 2) - read(p, o + 2);
  const l = span(dx, dy, dz),
    f = (l - seg) / l;
  const wa = weight(pinned, i),
    wb = weight(pinned, i + 1),
    w = wa + wb;
  if (w === 0) {
    return;
  }
  const fa = (f * wa) / w,
    fb = (f * wb) / w;
  bump(p, o, dx * fa);
  bump(p, o + 1, dy * fa);
  bump(p, o + 2, dz * fa);
  bump(p, q, -(dx * fb));
  bump(p, q + 1, -(dy * fb));
  bump(p, q + 2, -(dz * fb));
}

/** Each segment back to its length, from both ends in turn. */
function holdLengths(c: Chain, seg: number): void {
  for (let k = 0; k < 2; k++) {
    for (let j = 0; j + 1 < c.n; j++) {
      stretch(c, k === 0 ? j : c.n - 2 - j, seg);
    }
  }
}

/** Push the point at `p[o..o+2]` out of the box (grown by r) through its nearest face; it keeps no speed into the box (`prev`). */
function outOf({ p, prev, r }: Chain, o: number, bx: Solid): void {
  let best = -1,
    gap = Infinity,
    to = 0,
    up = false;
  for (let j = 0; j < 3; j++) {
    const lo = (bx.min[j] ?? 0) - r,
      hi = (bx.max[j] ?? 0) + r,
      q = read(p, o + j);
    if (q <= lo || q >= hi) {
      return;
    }
    if (q - lo < gap) {
      gap = q - lo;
      best = j;
      to = lo;
      up = false;
    }
    if (hi - q < gap) {
      gap = hi - q;
      best = j;
      to = hi;
      up = true;
    }
  }
  const k = o + best;
  p[k] = to;
  if (up ? read(p, k) < read(prev, k) : read(p, k) > read(prev, k)) {
    prev[k] = read(p, k);
  }
}

/** Push the point at `p[o..o+2]` back to its side of the plane (r off it); it keeps no speed into the plane. */
function offPlane({ p, prev, r }: Chain, o: number, { n, d }: Plane): void {
  const [x, y, z] = n,
    e = read(p, o) * x + read(p, o + 1) * y + read(p, o + 2) * z - d - r;
  if (e >= 0) {
    return;
  }
  bump(p, o, -(x * e));
  bump(p, o + 1, -(y * e));
  bump(p, o + 2, -(z * e));
  const v =
    (read(p, o) - read(prev, o)) * x +
    (read(p, o + 1) - read(prev, o + 1)) * y +
    (read(p, o + 2) - read(prev, o + 2)) * z;
  if (v < 0) {
    bump(prev, o, x * v);
    bump(prev, o + 1, y * v);
    bump(prev, o + 2, z * v);
  }
}

/**
 * What the cable lies on and goes round: a point pushed out keeps no speed into it (it lies there; a bounce off it, pulled back by its
 * neighbours, shakes a taut cable).
 */
function keepOff(c: Chain, { planes, solids }: Hold): void {
  for (let i = 0; i < c.n; i++) {
    if (c.pinned[i] === 1) {
      continue;
    }
    for (const pl of planes) {
      offPlane(c, i * 3, pl);
    }
    for (const bx of solids) {
      outOf(c, i * 3, bx);
    }
  }
}

/** Set the pinned points back on their pins, still. */
export function pinDown({ p, prev }: Chain, pins: readonly Pin[]): void {
  for (const [i, q] of pins) {
    p.set(q, i * 3);
    prev.set(q, i * 3);
  }
}

/** The constraints, a few passes: the stiffness (before the lengths, which have the last word), the bend limit, the lengths, what it lies on. */
export function relax(c: Chain, h: Hold): void {
  for (let pass = 0; pass < PASSES; pass++) {
    if (h.stiff > 0) {
      easeBends(c, h.stiff);
    }
    limitBends(c, h);
    holdLengths(c, h.seg);
    keepOff(c, h);
    pinDown(c, h.pins);
  }
}
