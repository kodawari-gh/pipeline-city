// What the room allows of the orbit camera (docs/render/interact.md "Camera"): the free stretch of the line of sight among the walls and
// the furniture, and the view moved to keep the eye in it. How far a turn may go: `turnreach.ts`. Pure maths.
import { LIMITS, NEAR, distanceOf } from './camera';
import type * as cameraTypes from './camera';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** One number per world axis (x, y, z). */
type Vec = readonly [number, number, number];
type Axis = 0 | 1 | 2;
const AXES: readonly Axis[] = [0, 1, 2];
const perAxis = (f: (i: Axis) => number): Vec => [f(0), f(1), f(2)];

/** What the eye sweeps on each axis, per unit of its distance along the line of sight: from `lo` to `hi`. */
interface Swept {
  lo: Vec;
  hi: Vec;
}

/** The eye keeps this far off a block, and keeps its near plane off it for a screen up to this wide: a block is never cut open. */
const BLOCK_GAP = 150,
  MAX_ASPECT = 2.4;

/**
 * The stretch [t0, t1] of the line of sight (t: the eye's distance from the target p) where the eye or its near plane comes within `gap` of
 * the box b, or null. On each axis they span p + t·lo to p + t·hi, so each face of the box gives a half-line of t; the stretch is their meet.
 */
function blocked(p: Vec, { lo, hi }: Swept, { b, gap }: { b: cameraTypes.Room; gap: number }): [number, number] | null {
  const bl: Vec = [b.x0, b.y0, b.z0],
    bh: Vec = [b.x1, b.y1, b.z1];
  let t0 = 0,
    t1 = Infinity;
  for (const i of AXES) {
    // p + t·lo <= bh + gap and p + t·hi >= bl - gap, each as a·t >= c
    for (const [a, c] of [
      [-lo[i], p[i] - bh[i] - gap],
      [hi[i], bl[i] - gap - p[i]],
    ] as const) {
      if (Math.abs(a) < 1e-12) {
        if (c > 0) {
          return null;
        }
      } else if (a > 0) {
        t0 = Math.max(t0, c / a);
      } else {
        t1 = Math.min(t1, c / a);
      }
    }
  }
  return t0 <= t1 ? [t0, t1] : null;
}

/** How far the eye gets from the target p along d before it leaves the room. */
function roomEnd(p: Vec, d: Vec, r: cameraTypes.Room): number {
  const lo: Vec = [r.x0, r.y0, r.z0],
    hi: Vec = [r.x1, r.y1, r.z1];
  let room = Infinity;
  for (const i of AXES) {
    if (Math.abs(d[i]) < 1e-9) {
      continue;
    }
    room = Math.min(room, ((d[i] > 0 ? hi[i] : lo[i]) - p[i]) / d[i]);
  }
  return Math.max(0, room);
}

/**
 * What the eye sweeps on each axis, per unit of its distance along d: itself, and its near plane (NEAR of the way back to the target, half as
 * high as NEAR·tan(fov/2) along the screen's up, up to MAX_ASPECT times that along its right).
 */
function sweptBy(v: cameraTypes.OrbitView, d: Vec, fov: number): Swept {
  const c = Math.cos(v.pitch),
    sy = Math.sin(v.yaw),
    cy = Math.cos(v.yaw),
    sp = Math.sin(v.pitch);
  const k = NEAR * Math.tan((fov * Math.PI) / 360),
    right: Vec = [cy, 0, -sy],
    up: Vec = [-sy * sp, c, -cy * sp];
  const mid = perAxis((i) => (1 - NEAR) * d[i]),
    e = perAxis((i) => k * (Math.abs(right[i]) * MAX_ASPECT + Math.abs(up[i])));
  return { lo: perAxis((i) => Math.min(d[i], mid[i] - e[i])), hi: perAxis((i) => Math.max(d[i], mid[i] + e[i])) };
}

/** What the blocks take of a line of sight: the stretches (nearest first), the nearest face on the way, and whether the target is in one. */
interface Barred {
  spans: [number, number][];
  face: number;
  inside: boolean;
}

/** The stretches where the eye may not stand; a block the target is at counts from the target, if the eye would go into it. */
function barred(p: Vec, { d, swept }: { d: Vec; swept: Swept }, blocks: readonly cameraTypes.Room[]): Barred {
  const spans: [number, number][] = [];
  let face = Infinity,
    inside = false;
  for (const b of blocks) {
    const s = blocked(p, swept, { b, gap: BLOCK_GAP });
    if (!s) {
      continue;
    }
    if (s[0] > 0) {
      spans.push(s);
      face = Math.min(face, s[0]);
      continue;
    }
    const into = blocked(p, { lo: d, hi: d }, { b, gap: 0 });
    if (!into || into[1] <= into[0] + 1e-6) {
      continue;
    }
    spans.push([0, s[1]]);
    if (into[0] > 0) {
      face = Math.min(face, into[0]);
    } else {
      inside = true;
    }
  }
  spans.sort((a, b) => a[0] - b[0]);
  return { spans, face, inside };
}

/** What `sight` takes besides the view and the room: the furniture, and the widest fov the near plane is sized for (else the view's). */
export interface SightOpts {
  blocks?: readonly cameraTypes.Room[] | undefined;
  fov?: number;
}

/**
 * The stretch [near, far] of the line of sight (t: the eye's distance from the target) where the eye may stand: the first one free of the
 * blocks, inside the room (the target is in it). A block on the way stops the eye and its near plane (sized for a `fov`) short of it. From a
 * target at a block, or in one, the eye may move away; if that takes it into the block, it goes on through and out of the far side (and out
 * of any block that touches it there: `near`). Where the room ends first, it stops short of the block's face, or, from inside the block,
 * backs out as far as the room lets it.
 */
export function sight(
  v: cameraTypes.OrbitView,
  r: cameraTypes.Room,
  { blocks = [], fov = v.fov }: SightOpts = {},
): [number, number] {
  const c = Math.cos(v.pitch);
  const d: Vec = [Math.sin(v.yaw) * c, Math.sin(v.pitch), Math.cos(v.yaw) * c],
    p: Vec = [v.x, v.y, v.z];
  const room = roomEnd(p, d, r);
  if (blocks.length === 0) {
    return [0, room];
  }
  const { spans, face, inside } = barred(p, { d, swept: sweptBy(v, d, fov) }, blocks);
  let near = 0,
    far = room;
  for (const [a, b] of spans) {
    if (a > near) {
      far = Math.min(far, a);
      break;
    }
    near = Math.max(near, b);
  }
  if (near <= far) {
    return [near, far];
  }
  return inside ? [room, room] : [0, Math.min(room, face)];
}

/** How far the eye can go from the target along its line of sight (the far end of its `sight`). */
export const reach = (v: cameraTypes.OrbitView, r: cameraTypes.Room, o: SightOpts = {}): number => sight(v, r, o)[1];

/** What `keepInside` takes besides the view and the room (see there). */
export interface KeepOpts {
  targetZ0?: number;
  fovBase?: number;
  fovMax?: number;
  restore?: boolean;
  blocks?: readonly cameraTypes.Room[];
}

/**
 * `v` with its eye inside the room: the walls, the floor and the ceiling then hide all that is outside. The target is first moved into the room
 * (`z0` may be behind the eye's own limit, `targetZ0`). A room view (a fov of `fovBase` or more) widens its fov up to `fovMax` to keep the
 * height it shows from closer; past that, or for a narrower view, the height comes down. `restore`: a widened fov goes back toward `fovBase`
 * when the room allows it (a goal); an eased view never narrows here, so it does not jump. `blocks`: the furniture, which the eye keeps out of
 * as it keeps off the walls; from a target at a piece or in it, the eye backs out through it and the height comes up (`sight`).
 */
export function keepInside(v: cameraTypes.OrbitView, r: cameraTypes.Room, o: KeepOpts = {}): cameraTypes.OrbitView {
  const base = o.fovBase ?? 26,
    max = o.fovMax ?? 40;
  const out = { ...v, x: clamp(v.x, r.x0, r.x1), y: clamp(v.y, r.y0, r.y1), z: clamp(v.z, o.targetZ0 ?? r.z0, r.z1) };
  // (the near plane is sized for the widest fov this view may take)
  const fov = out.fov >= base - 1e-6 ? Math.max(max, out.fov) : out.fov;
  const [near, far] = sight(out, r, { blocks: o.blocks, fov });
  if (out.fov >= base - 1e-6) {
    const need = (2 * Math.atan(out.height / (2 * Math.max(1, far))) * 180) / Math.PI;
    out.fov =
      o.restore === true ? clamp(need, base, max) : clamp(Math.max(need, out.fov), base, Math.max(max, out.fov));
  }
  const tan = Math.tan((out.fov * Math.PI) / 360);
  if (distanceOf(out) > far * (1 + 1e-9)) {
    out.height = Math.max(LIMITS.heightMin, 2 * far * tan);
  }
  if (distanceOf(out) < near * (1 - 1e-9)) {
    out.height = Math.min(LIMITS.heightMax, 2 * near * tan);
  }
  return out;
}

/** The step (world units along y) and the number of steps each way that `keepWhole` tries. */
const SLIDE = 80,
  SLIDES = 60;

/** What `keepWhole` takes besides the view and the room: `keepInside`'s options, and how it slides the target (see there). */
export interface WholeOpts extends KeepOpts {
  share?: number;
  toward?: number | undefined;
}

/**
 * `keepInside` for a view that is placed by fitting (the overview) or flies to such a place, not one the player moves. A target a little under a block's
 * face (the desk's top, with the eye above it) leaves the eye a line of sight of a few thousand units before the block, and `keepInside` shrinks the view to
 * a sliver of the room: the underside of the desk and the blind. The target slides up or down by the least that gives the view back `share` of the height
 * the room alone allows. `toward`: the y a flight goes to; the slide then goes that way (as far as it takes to clear the block), so a view on its way is never
 * held back above the block. Without it the slide is the shortest, up or down.
 */
export function keepWhole(v: cameraTypes.OrbitView, r: cameraTypes.Room, o: WholeOpts = {}): cameraTypes.OrbitView {
  const { share = 0.6, toward } = o;
  const kept = keepInside(v, r, o);
  if (o.blocks === undefined || o.blocks.length === 0) {
    return kept;
  }
  const room = keepInside(v, r, { ...o, blocks: [] }).height;
  if (kept.height >= room * share) {
    return kept;
  }
  const steps = Array.from({ length: SLIDES }, (_, i) => (i + 1) * SLIDE),
    way = toward !== undefined && toward < v.y ? -1 : 1;
  // (a flight: toward its goal, then back; else up and down by turns, the shortest first)
  for (const d of toward === undefined
    ? steps.flatMap((s) => [s, -s])
    : [...steps.map((s) => way * s), ...steps.map((s) => -way * s)]) {
    const slid = keepInside({ ...v, y: v.y + d }, r, o);
    if (slid.height >= room * share) {
      return slid;
    }
  }
  return kept;
}
