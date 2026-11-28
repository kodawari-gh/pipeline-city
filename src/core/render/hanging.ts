// How a loose cable hangs and falls (`cable.ts` paints it). A cable that is not routed along the board hangs from its fixed end the way
// a real one does: a stiff stub, then a catenary of fixed length (`hangCable`). A plug that is let go falls, swings on its tether and
// settles (`stepFall`). Nothing here is random. docs/render/board.md "Cable look and physics".

import type { Pt } from './cable';

// ---------------------------------------------------------------- hanging

/** Chaikin corner cutting that keeps both ends (smooths the join of the stub and the catenary). */
function smooth(pts: Pt[], rounds: number): Pt[] {
  let cur = pts;
  for (let r = 0; r < rounds; r++) {
    const out: Pt[] = cur.slice(0, 1);
    for (const [i, b] of cur.slice(1).entries()) {
      const a = cur[i] ?? b;
      out.push(
        [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
        [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75],
      );
    }
    out.push(...cur.slice(-1));
    cur = out;
  }
  return cur;
}

/**
 * A hanging cable of length `len` between two points, sagging under gravity (screen down): sampled `n` + 1 points. It is a catenary:
 * the curve a rope takes. A rope no longer than the chord is a straight line. Two points one above the other make the rope hang as a loop
 * to the side, which is what a real cable does there.
 */
export function catenary(a: Pt, b: Pt, { len, n = 28 }: { len: number; n?: number | undefined }): Pt[] {
  const sign = b[0] >= a[0] ? 1 : -1,
    dx = Math.abs(b[0] - a[0]),
    dyu = a[1] - b[1]; // dyu: how far the far end is above the near end
  const chord = Math.hypot(dx, dyu);
  const line = (): Pt[] =>
    Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as Pt);
  if (len <= chord * 1.002) {
    return line();
  }
  if (dx < 6) {
    // a loop to the side, as wide as the slack needs
    const dy = b[1] - a[1],
      bulge = 0.5 * Math.sqrt(Math.max(0, len * len - dy * dy));
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      return [a[0] + (b[0] - a[0]) * t + Math.sin(Math.PI * t) * bulge * (sign || 1), a[1] + dy * t] as Pt;
    });
  }
  const need = Math.sqrt(Math.max(0, len * len - dyu * dyu));
  // solve 2 k sinh(dx / 2k) = need for the sag parameter k: the left side falls from infinity (slack) to dx (taut) as k grows
  let lo = dx / 1400,
    hi = 1e7;
  for (let i = 0; i < 90; i++) {
    const k = Math.sqrt(lo * hi);
    if (2 * k * Math.sinh(dx / (2 * k)) > need) {
      lo = k;
    } else {
      hi = k;
    }
  }
  const k = Math.sqrt(lo * hi),
    xm = (dx - k * Math.log((len + dyu) / Math.max(1e-6, len - dyu))) / 2;
  const h = (x: number) => k * Math.cosh((x - xm) / k),
    h0 = h(0);
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = (dx * i) / n;
    return [a[0] + sign * x, a[1] - (h(x) - h0)] as Pt;
  });
}

export interface HangOpts {
  /** Cable length from the fixed end to the plug tip; default a little more than the distance (a loose, relaxed cable). */
  len?: number;
  /** How far the cable runs straight out of the fixed end before it bends (the stiffness of the sleeve). */
  stub?: number;
  /** Samples. */
  n?: number;
  /** A surface the cable lies on (screen y; the cable cannot go below it): the roof of the PSU, the desk. */
  floor?: number;
}

/**
 * A cable hanging from its fixed end `anchor` (leaving it along `dir`) to its plug at `tip`: a short stiff stub, then a catenary. If the
 * cable is shorter than the distance it is pulled taut (a straight line). Use it for every cable that is not routed along the board:
 * the one in the hand, the plugs that lie loose, the PSU leads that hang from their sockets.
 */
export function hangCable({ anchor, dir, tip }: { anchor: Pt; dir: Pt; tip: Pt }, o: HangOpts = {}): Pt[] {
  const d = Math.hypot(tip[0] - anchor[0], tip[1] - anchor[1]);
  const len = o.len ?? Math.max(d * 1.12, d + 90);
  const stub = Math.min(o.stub ?? 90, len * 0.3, d * 0.6 + 1);
  const s1: Pt = [anchor[0] + dir[0] * stub, anchor[1] + dir[1] * stub];
  const body = catenary(s1, tip, { len: Math.max(0, len - stub), n: o.n });
  const out = smooth([anchor, ...body], 2);
  const { floor } = o;
  return floor === undefined ? out : out.map(([x, y]) => [x, Math.min(y, floor)] as Pt);
}

// ---------------------------------------------------------------- falling

export interface Fall {
  /** The plug's centre, and its speed (world units per second). */
  p: Pt;
  v: Pt;
  /** Turn of the plug (radians) and its spin. */
  rot: number;
  spin: number;
  /** The plug has come to rest. */
  done: boolean;
}

/** A plug let go at `p`. It keeps the speed the pointer had (`v`). */
export const startFall = (p: Pt, v: Pt = [0, 0]): Fall => ({
  p: [p[0], p[1]],
  v: [v[0], v[1]],
  rot: 0,
  spin: v[0] * 0.0006,
  done: false,
});

const GRAVITY = 9000,
  BOUNCE = 0.32,
  DRAG = 0.8;

/** What holds a falling plug: the cable's fixed end and length, where it comes to lie and the floor level (default: `rest[1]`). */
export interface Tether {
  anchor: Pt;
  len: number;
  rest: Pt;
  floorY?: number;
}

/**
 * Advance a falling plug by `dt` seconds. It falls under gravity on the cable's tether (`anchor`, `len`: the cable pulls it back when it
 * goes taut, and the swing follows), lands on the floor level `floorY` (`rest[1]`), bounces a little, slides toward `rest` and stops there.
 */
export function stepFall(f: Fall, dt: number, { anchor, len, rest, floorY = rest[1] }: Tether): Fall {
  if (f.done) {
    return f;
  }
  const h = Math.min(dt, 1 / 30);
  f.v[1] += GRAVITY * h;
  f.v[0] *= Math.exp(-DRAG * h);
  f.v[1] *= Math.exp(-DRAG * 0.3 * h);
  f.p[0] += f.v[0] * h;
  f.p[1] += f.v[1] * h;
  f.rot += f.spin * h;
  f.spin *= Math.exp(-3 * h);
  // the tether: past the cable's length the plug is held on a circle round the anchor and loses its outward speed
  const dx = f.p[0] - anchor[0],
    dy = f.p[1] - anchor[1],
    d = Math.hypot(dx, dy);
  if (d > len && d > 0) {
    const nx = dx / d,
      ny = dy / d,
      vn = f.v[0] * nx + f.v[1] * ny;
    f.p[0] = anchor[0] + nx * len;
    f.p[1] = anchor[1] + ny * len;
    if (vn > 0) {
      f.v[0] -= nx * vn * 1.3;
      f.v[1] -= ny * vn * 1.3;
    }
  }
  if (f.p[1] >= floorY) {
    f.p[1] = floorY;
    f.v[1] = f.v[1] > 260 ? -f.v[1] * BOUNCE : 0;
    f.v[0] += (rest[0] - f.p[0]) * 14 * h;
    f.v[0] *= Math.exp(-9 * h); // slides to where it lies
    f.spin += (0.3 - f.rot) * 30 * h;
  }
  if (f.p[1] >= floorY - 0.5 && Math.abs(f.v[1]) < 1 && Math.abs(f.v[0]) < 4 && Math.abs(rest[0] - f.p[0]) < 6) {
    f.p = [rest[0], rest[1]];
    f.v = [0, 0];
    f.rot = 0.3;
    f.spin = 0;
    f.done = true;
  }
  return f;
}
