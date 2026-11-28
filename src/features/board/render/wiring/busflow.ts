// Signals on the board's traces: when two parts talk, a short bright packet runs along the lanes between them, the trace it has gone
// along stays lit behind it, and the light dies away a moment after it arrives. Nothing is lit between messages. Pixi drawing only; which
// bus talks, when and in which direction is the caller's (live.ts).
// Kept cheap on purpose (the strokes are rebuilt for every drawing, and Pixi cuts each into triangles): two plain strokes a lane, a trail and a
// head, with square ends and mitred corners, no halo and no white core. Round caps and joins were the largest part of that cutting (docs/render/live.md "Performance").

import { Graphics } from 'pixi.js';
import { mix } from '@/core/render/ink';
import { must } from '@/core/render/must';
import type { Lane, Pt } from './routes';

/** How fast a signal runs along a trace (world units per game ms), and the shortest and longest time one trip takes (ms). */
const SIGNAL_SPEED = 9;
export const MIN_MS = 170;
export const MAX_MS = 340;
/** How long a trace stays lit after the packet has arrived (ms). */
export const FADE_MS = 220;
/** Length of the packet's bright head along the trace (world units). */
const HEAD = 150;
const MAX_RUNS = 64;
/** A message lights at most this many lanes of a wide link (a x16 slot has 32): every drawing strokes each lit lane twice. */
export const MAX_LIT = 8;

/** One message on a set of parallel lanes. `dir` 1 runs from each lane's first point to its last, -1 the other way. */
interface Run {
  lanes: Lane[];
  dir: 1 | -1;
  color: string;
  bright: string;
  w: number;
  t0: number;
  dur: number;
}

/** How long one trip along `lanes` takes (ms): the longest lane at the signal's speed, between `MIN_MS` and `MAX_MS`. */
export const tripMs = (lanes: readonly Lane[]): number => {
  const lengths = lanes.map((l) => l.len),
    longest = Math.max(0, ...lengths);
  return Math.max(MIN_MS, Math.min(MAX_MS, longest / SIGNAL_SPEED));
};

/** The part of a lane between arc lengths `a` and `b` (clamped to the lane). */
export function slice(lane: Lane, a: number, b: number): Pt[] {
  const from = Math.max(0, a),
    to = Math.min(lane.len, b);
  if (to - from < 0.5) {
    return [];
  }
  const out: Pt[] = [];
  let s = 0;
  for (const [i, d] of lane.seg.entries()) {
    const s0 = s;
    s += d;
    if (s <= from || s0 >= to) {
      continue;
    }
    const p = must(lane.pts[i], 'lane point'),
      q = must(lane.pts[i + 1], 'lane point');
    const at = (x: number): Pt => {
      const f = d ? (x - s0) / d : 0;
      return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
    };
    if (out.length === 0) {
      out.push(at(Math.max(from, s0)));
    }
    out.push(at(Math.min(to, s))); // (the end of this stretch is the start of the next)
  }
  return out;
}

/** The parts of arc lengths `a..b` on the surface: where a lane dives (`Lane.hops`) nothing shows. */
function surfaced(lane: Lane, a: number, b: number): [number, number][] {
  const out: [number, number][] = [];
  let at = a;
  for (const [h0, h1] of lane.hops ?? []) {
    if (h1 <= at) {
      continue;
    }
    if (h0 >= b) {
      break;
    }
    if (h0 > at) {
      out.push([at, h0]);
    }
    at = h1;
  }
  if (at < b) {
    out.push([at, b]);
  }
  return out;
}

/** One message to put on the lanes. */
export interface Send {
  lanes: Lane[];
  dir: number;
  color: string;
  /** Game time the message starts at. */
  now: number;
  w: number;
  /** Extra wait before it starts (ms). */
  delay?: number;
}

/** One stroke of a packet on one lane: `from..to` is travelled distance. */
interface Stroke {
  lane: Lane;
  from: number;
  to: number;
  color: string;
  alpha: number;
}

/** The packets in flight on one layer. */
export class BusFlow {
  readonly g = new Graphics();
  private runs: Run[] = [];

  constructor() {
    this.g.blendMode = 'add';
  }

  /** Start a message on `lanes` at game time `now` (+ `delay`). Returns how long the trip takes, so a next hop can start when this one ends. */
  send({ lanes, dir, color, now, w, delay = 0 }: Send): number {
    const dur = tripMs(lanes),
      every = Math.ceil(lanes.length / MAX_LIT);
    this.runs.push({
      lanes: every > 1 ? lanes.filter((_, i) => (i + 1) % every === 0) : lanes,
      dir: dir < 0 ? -1 : 1,
      color,
      bright: mix(color, '#ffffff', 0.35),
      w,
      t0: now + delay,
      dur,
    });
    if (this.runs.length > MAX_RUNS) {
      this.runs.shift();
    }
    return dur;
  }

  clear(): void {
    this.runs.length = 0;
    this.g.clear();
  }

  get busy(): boolean {
    return this.runs.length > 0;
  }

  /** Draw the packets at game time `now`; `show` false (the interior is hidden) only lets them age. */
  frame(now: number, zoom: number, show: boolean): void {
    const { g } = this;
    g.clear();
    this.runs = this.runs.filter((r) => now < r.t0 + r.dur + FADE_MS);
    if (!show) {
      return;
    }
    const minW = 2.2 / Math.max(zoom, 0.05);
    for (const r of this.runs) {
      const age = now - r.t0;
      if (age < 0) {
        continue;
      }
      const u = Math.min(1, age / r.dur),
        fade = age > r.dur ? 1 - (age - r.dur) / FADE_MS : 1;
      const w = Math.max(r.w, minW);
      for (const lane of r.lanes) {
        const d = u * lane.len,
          head = Math.min(HEAD, lane.len * 0.3);
        this.paint(r.dir, w, { lane, from: 0, to: d - head, color: r.color, alpha: 0.3 * fade });
        this.paint(r.dir, w, { lane, from: d - head, to: d, color: r.bright, alpha: 0.9 * fade });
      }
    }
  }

  private paint(dir: number, width: number, { lane, from, to, color, alpha }: Stroke): void {
    const { g } = this;
    // travelled distance `from..to` counts from the lane's start when dir is 1, from its end when dir is -1
    for (const [a, b] of dir > 0 ? surfaced(lane, from, to) : surfaced(lane, lane.len - to, lane.len - from)) {
      const pts = slice(lane, a, b);
      const [start, ...rest] = pts;
      if (!start || rest.length === 0) {
        continue;
      }
      g.moveTo(start[0], start[1]);
      for (const [x, y] of rest) {
        g.lineTo(x, y);
      }
      g.stroke({ width, color, alpha });
    }
  }
}
