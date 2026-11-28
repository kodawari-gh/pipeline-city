// The motion of a part coming out of the machine and going back in (the build mode, buildmode3d.ts). Pure: a keyframe list per kind of part (`motion/`) and a
// pose function, so the build mode only moves the part's group by the pose. The removal order comes from the graph (`sim/removal.ts`); this says how each step
// looks. Offsets are in layout units in the machine's frame: +x east (toward the drive cage), +y up the case, +z out of the board toward the glass. Fitting a
// part plays its removal backwards, with the fit wording. A part turns about its own middle (`placed`), never about the machine's origin.

import { must } from '@/core/render/must';
import { curveOf, hermite } from './motion/curve';
import { HOME } from './motion/keys';
import { MOTIONS } from './motion/table';
import type { Motion } from './motion/types';

export { PUMP_TWIST } from './motion/keys';
export type { Motion } from './motion/types';

/** The motion for a kind of part (every kind has one; an unknown kind gets the plain lift). */
export function motionFor(kind: string): Motion {
  return MOTIONS[kind] ?? must(MOTIONS['tpm'], 'tpm motion');
}

export const motionKinds = (): string[] => Object.keys(MOTIONS);

/** The seconds a motion takes, one way. */
export const motionSeconds = (m: Motion): number => m.keys.reduce((s, x) => s + x.sec, 0);

export interface Pose {
  offset: [number, number, number];
  turn: number;
  /** The loop's hose ends off their fittings (0 on, 1 free): only the hoses read it. */
  slide: number;
  /** The words for this moment. */
  label: string;
  /** 0 at the seat, 1 at the end of the way out. */
  out: number;
  /** A card tips about its short side (rad) as it is pulled out end first, and flattens as it is carried away. */
  tilt: number;
}

/** How far (layout units) a part presses in, and how far it rocks (rad), while a latch or a screw is worked. */
const HOLD_PRESS = -14,
  HOLD_ROCK = 0.012;

const ease = (t: number): number => t * t * (3 - 2 * t);
const unit = (x: number): number => Math.max(0, Math.min(1, x));

/**
 * The pose `t` seconds into the removal (`dir` 'out') or the fitting ('in': the same keys played backwards, so t = 0 is the part far away and the
 * last moment is the part seated). `t` past the end clamps.
 */
export function poseAt(m: Motion, t: number, dir: 'out' | 'in' = 'out'): Pose {
  const { keys } = m,
    total = motionSeconds(m);
  if (keys.length === 0) {
    return { offset: [...HOME], turn: 0, slide: 0, label: '', out: 0, tilt: 0 };
  }
  const s = Math.max(0, Math.min(total, dir === 'out' ? t : total - t)); // the time along the way out
  const c = curveOf(m);
  let i = 0;
  while (i < keys.length - 1 && s > (c.t[i + 1] ?? 0)) {
    i++;
  }
  const key = must(keys[i], 'keyframe'),
    from = c.t[i] ?? 0,
    h = (c.t[i + 1] ?? 0) - from,
    raw = h > 0 ? unit((s - from) / h) : 1;
  const at = (j: number): number => {
    const v = must(c.v[j], 'curve values'),
      d = must(c.d[j], 'curve slopes');
    return hermite({ y0: v[i] ?? 0, y1: v[i + 1] ?? 0, m0: d[i] ?? 0, m1: d[i + 1] ?? 0 }, h, raw);
  };
  const offset: [number, number, number] = [at(0), at(1), at(2)];
  let turn = at(3);
  // a hold (a latch, a screw, a lever): the part does not travel but it does not freeze: it presses in and rocks a little (zero at both ends)
  if (key.hold === true) {
    const bump = Math.sin(Math.PI * raw);
    if (m.flat !== true) {
      offset[2] += HOLD_PRESS * bump;
    }
    turn += HOLD_ROCK * Math.sin(2 * Math.PI * raw) * bump;
  }
  const reach = Math.hypot(...must(keys.at(-1), 'last keyframe').at) || 1,
    first = keys.find((x) => x.at !== HOME)?.at ?? HOME;
  return {
    offset,
    turn,
    slide: at(4),
    label: dir === 'out' ? key.remove : key.fit,
    out: Math.min(1, Math.hypot(...offset) / reach),
    tilt: (m.tilt ?? 0) * Math.sin(Math.PI * Math.min(1, Math.hypot(...offset) / (Math.hypot(...first) || 1))),
  };
}

/**
 * Where a part's group goes for a pose: its turn is about `pivot` (the part's own middle, x and y in the group's parent frame), not about the parent's
 * origin. The parts are built at the machine's origin with absolute coordinates, so a plain `rotation.z` would swing a part around that far-off point.
 */
// oxlint-disable-next-line eslint/max-params -- a positional signature that buildmotion.test.ts calls
export function placed(
  base: readonly [number, number, number],
  pivot: readonly [number, number],
  turn: number,
  offset: readonly [number, number, number],
): [number, number, number] {
  const cs = Math.cos(turn),
    sn = Math.sin(turn),
    dx = base[0] - pivot[0],
    dy = base[1] - pivot[1];
  return [pivot[0] + cs * dx - sn * dy + offset[0], pivot[1] + sn * dx + cs * dy + offset[1], base[2] + offset[2]];
}

/** How long (s) a part takes to fade at the far end of its way, at most `FADE_SHARE` of its motion. */
const FADE_SECONDS = 0.3,
  FADE_SHARE_MAX = 0.5;

/**
 * How solid a part is drawn `t` seconds into a motion (`PartFade`): 1 at its seat and along most of the way, fading to 0 over the last stretch of
 * the way out, so it never pops out of sight; going in ('in') it comes from 0 at the far end. A part that does not travel (a hold alone) stays solid.
 */
export function solidAt(m: Motion, t: number, dir: 'out' | 'in' = 'out'): number {
  const total = motionSeconds(m);
  if (m.keys.every((x) => x.hold === true)) {
    return 1;
  }
  // (the fade runs across the whole last lift, the carry away: a cooler that rises over the CPU is gone by the time it blocks the view of it)
  const last = must(m.keys.at(-1), 'last keyframe'),
    s = Math.max(0, Math.min(total, dir === 'out' ? t : total - t)),
    f = Math.min(Math.max(FADE_SECONDS, last.sec), total * FADE_SHARE_MAX);
  return f > 0 ? 1 - ease(unit((s - (total - f)) / f)) : 1;
}

/**
 * How far a socket's latches are open (0 shut, 1 open) `t` seconds into a motion whose first key is the hold that works them: they open during that
 * hold when the part comes out ('out') and stay open while it is away; going in ('in') they are open until the part is seated, then close.
 */
export function latchOpen(m: Motion, t: number, dir: 'out' | 'in'): number {
  const holdSec = m.keys[0]?.sec ?? 0,
    first = holdSec === 0 ? 1 : holdSec,
    total = motionSeconds(m),
    s = Math.max(0, Math.min(total, dir === 'out' ? t : total - t)),
    u = Math.min(1, s / first);
  return ease(u);
}
