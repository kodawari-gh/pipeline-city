// Holding a cable's plug in 3D (docs/render/three.md): the plug rides over what is under the pointer on a spring and its strands
// swing from their grommet as live ropes (rope.ts `Rope`) of the length they have seated. Near its socket it squares up; inside the snap zone it
// lines up in front of the mouth, and let go there it slides in and clicks. A seated plug pulls out against its latch and pops free; one let go
// away from its socket falls on its cable and stays where it lands. Machine3D builds the cable from its rig (cablerig3d.ts); the hand holds it
// while the player does, then hands it back.
import { Group, Mesh, Plane, Quaternion, Raycaster, Vector2, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { connectCable, disconnectCable } from '@/app/store';
import { disposeTree, place } from '@/core/render/three/geometry';
import { findById, seeThrough } from '@/core/render/three/pick';
import { Rope, lengthOf } from '@/core/render/three/rope';
import type * as ropeTypes from '@/core/render/three/rope';
import { Sleeve } from '@/core/render/three/sleeve';
import { samplesFor, sleeveMat } from './cables3d';
import {
  exitAt,
  freedom,
  looseAt,
  looseState,
  middle,
  pivotOf,
  reelAt,
  resample,
  setPose,
  spineEnv,
  spineLength,
  withinCable,
} from './cablerig3d';
import type * as cablerig3dTypes from './cablerig3d';
import type { Machine3D } from './machine3d';

/** The spring that carries the plug to the pointer (per second, critically damped). */
const OMEGA = 25;
/** Screen distances (px) from the point in front of the socket: the plug squares up from FAR_PX in, and snaps inside SNAP_PX. */
export const SNAP_PX = 70,
  FAR_PX = 260;
/** Pointer travel (px) that pops a seated plug free. */
export const POP_PX = 90;
/** Seconds: the slide in (at the least), the click, a slide back, the hand-over to the built cable, the wait for the sim to take the plug. */
const INSERT_S = 0.18,
  CLICK_S = 0.05,
  RESEAT_S = 0.12,
  BLEND_S = 0.3,
  CONFIRM_S = 1.5,
  FALL_MAX_S = 3;
/** Rope steps per frame. */
const STEPS = 4;
/** How far a held plug keeps off the parts and the walls (about half a plug), and the share of its cable's reach it may go out to (the rest is
 *  slack: a cable pulled taut over an edge shakes; at its socket it may use all of it). */
const CLEAR = 80,
  REACH = 0.92;

// ------------------------------------------------------------------ the motion (pure)
/** One step of a critically damped spring toward `goal`, exact for any dt: the new value and velocity. */
export function springStep(x: number, v: number, goal: number, w: number, dt: number): [number, number] {
  const e = x - goal,
    k = v + w * e,
    d = Math.exp(-w * dt);
  return [goal + (e + k * dt) * d, (v - w * k * dt) * d];
}

/** How long a plug takes to slide in over `engage` units: longer for a long run (a mains plug fed through the desk). */
export const insertTime = (engage: number): number => Math.min(0.4, INSERT_S * Math.max(1, engage / 300));

/** Seconds a cable of this length (the mean of its strands') takes to run out of its hole to its end, or to be taken back: a longer one is a longer run. */
export const reelTime = (len: number): number => Math.min(1.8, 0.5 + len / 2600);

/**
 * How far along its run a cable is `t` seconds in (0 to 1). A run takes `run` seconds, eased at both ends, up to the share `pre` of the way; a push-in (`push` more
 * seconds, 0 for none) then takes the plug the rest of the way, speeding into the latch as `insertOffset` does. `pre` 1 and no push: the run alone.
 */
export function reelShare(t: number, run: number, push: number, pre: number): number {
  if (t < run || push <= 0) {
    const u = Math.min(1, Math.max(0, t / run));
    return pre * u * u * (3 - 2 * u);
  }
  const u = Math.min(1, (t - run) / push);
  return pre + (1 - pre) * u * u;
}

/** How far out of its socket a plug sliding in is at `t` (its engage's share, 1 to 0, speeding into the latch), then the click's nudge past 0. */
export function insertOffset(t: number, dur = INSERT_S): number {
  if (t < dur) {
    const u = t / dur;
    return 1 - u * u;
  }
  return -0.06 * Math.sin(Math.PI * Math.min(1, (t - dur) / CLICK_S));
}

/** A seated plug pulled `travel` px: how far it has come out (its engage's share: slowly, against the latch) and whether it has popped free. */
export function pullOffset(travel: number): { out: number; popped: boolean } {
  const u = Math.min(1, Math.max(0, travel) / POP_PX);
  return { out: 0.55 * u * u, popped: travel >= POP_PX };
}

/** How square to its socket a held plug turns: 0 farther than FAR_PX on screen, 1 inside SNAP_PX. */
export function snapWeight(px: number): number {
  const u = Math.min(1, Math.max(0, (FAR_PX - px) / (FAR_PX - SNAP_PX)));
  return u * u * (3 - 2 * u);
}

/** Closest solid the ray `o + t·d` meets past `tin` and nearer than `hit`, with the cosine of that face. */
function closerSolidHit(
  o: ropeTypes.V3,
  d: ropeTypes.V3,
  args: { solids: readonly ropeTypes.Solid[]; tin: number; hit: number; cos: number },
): { hit: number; cos: number } {
  const { tin } = args;
  let { hit, cos } = args;
  for (const b of args.solids) {
    let t0 = -Infinity,
      t1 = Infinity,
      axis = 0;
    for (let j = 0; j < 3 && t0 <= t1; j++) {
      if (Math.abs(d[j]!) < 1e-9) {
        if (o[j]! < b.min[j]! || o[j]! > b.max[j]!) {
          t0 = Infinity;
        }
        continue;
      }
      const u = (b.min[j]! - o[j]!) / d[j]!,
        v = (b.max[j]! - o[j]!) / d[j]!;
      if (Math.min(u, v) > t0) {
        t0 = Math.min(u, v);
        axis = j;
      }
      t1 = Math.min(t1, Math.max(u, v));
    }
    if (t0 <= t1 && t0 >= tin && t0 < hit) {
      hit = t0;
      cos = Math.abs(d[axis]!);
    }
  }
  return { hit, cos };
}

/**
 * Where a held plug rides under the pointer: `m` off the first face the ray `o + t·d` (`d` a unit vector) meets past the glass, a part's or a
 * floor's (a wall that faces `up`, as the deck does), back along the ray (`m` over the cosine to the face, so it keeps `m` off a slanted face
 * too). The walls round the sides do not stop it (`keepClear` brings it back inside them at its depth), nor a part it is already in where it
 * comes in. Null when the ray never comes in, or meets nothing.
 */
export function hover(
  o: ropeTypes.V3,
  d: ropeTypes.V3,
  env: { planes?: readonly ropeTypes.Plane[]; solids?: readonly ropeTypes.Solid[] },
  m: number,
  up: ropeTypes.V3,
): ropeTypes.V3 | null {
  let tin = 0,
    hit = Infinity,
    cos = 1;
  for (const pl of env.planes ?? []) {
    const s = o[0] * pl.n[0] + o[1] * pl.n[1] + o[2] * pl.n[2] - pl.d,
      c = d[0] * pl.n[0] + d[1] * pl.n[1] + d[2] * pl.n[2];
    if (s < 0) {
      if (c <= 0) {
        return null;
      }
      tin = Math.max(tin, -s / c);
    } else if (c < 0 && pl.n[0] * up[0] + pl.n[1] * up[1] + pl.n[2] * up[2] > 0.5 && s / -c < hit) {
      hit = s / -c;
      cos = -c;
    }
  }
  if (hit <= tin) {
    return null;
  }
  ({ hit, cos } = closerSolidHit(o, d, { solids: env.solids ?? [], tin, hit, cos }));
  if (!Number.isFinite(hit)) {
    return null;
  }
  const t = Math.max(tin, hit - m / Math.max(cos, 0.35));
  return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
}

/** Push `q` out through any wall it has come through, by the wall's amount plus `m`. */
function pushOutOfPlanes(q: ropeTypes.V3, planes: readonly ropeTypes.Plane[], m: number): void {
  for (const pl of planes) {
    const e = q[0] * pl.n[0] + q[1] * pl.n[1] + q[2] * pl.n[2] - pl.d - m;
    if (e < 0) {
      for (let j = 0; j < 3; j++) {
        q[j] = q[j]! - pl.n[j]! * e;
      }
    }
  }
}

/**
 * `p` kept `m` clear of the walls and out of the parts (both grown by `m`): over a part (toward the glass, +z) when that is inside the walls, else
 * out by the nearest side across the view (the shroud, which runs to the glass, puts it on its top).
 */
export function keepClear(
  p: ropeTypes.V3,
  env: { planes?: readonly ropeTypes.Plane[]; solids?: readonly ropeTypes.Solid[] },
  m: number,
): ropeTypes.V3 {
  const q: ropeTypes.V3 = [...p],
    planes = env.planes ?? [];
  const inside = (x: ropeTypes.V3) =>
    planes.every((pl) => x[0] * pl.n[0] + x[1] * pl.n[1] + x[2] * pl.n[2] - pl.d >= m);
  // a few rounds: a part it is lifted over may stand in another
  for (let round = 0; round < 4; round++) {
    let moved = false;
    for (const s of env.solids ?? []) {
      if (![0, 1, 2].every((j) => q[j]! > s.min[j]! - m && q[j]! < s.max[j]! + m)) {
        continue;
      }
      moved = true;
      if (inside([q[0], q[1], s.max[2] + m])) {
        q[2] = s.max[2] + m;
        continue;
      }
      let best = 0,
        gap = Infinity,
        to = 0;
      for (const j of [0, 1]) {
        const lo = s.min[j]! - m,
          hi = s.max[j]! + m;
        if (q[j]! - lo < gap) {
          gap = q[j]! - lo;
          best = j;
          to = lo;
        }
        if (hi - q[j]! < gap) {
          gap = hi - q[j]!;
          best = j;
          to = hi;
        }
      }
      q[best] = to;
    }
    if (!moved) {
      break;
    }
  }
  pushOutOfPlanes(q, planes, m);
  return q;
}

// ------------------------------------------------------------------ the hand
type Phase = 'pull' | 'reseat' | 'held' | 'insert' | 'wait' | 'eject' | 'fall' | 'blend';

interface Live {
  rig: cablerig3dTypes.CableRig;
  /** Where the model's strands leave it, in its socket. */
  exits: ropeTypes.RopeEnd[];
  pivot: Group;
  sleeve: Sleeve;
  mesh: Mesh;
  ropes: Rope[];
  /** Each strand's length (its seated one: it never changes), and how far the plug may turn from its seated turn (`freedom`). */
  lengths: number[];
  free: number;
  /** What the plug rides over and its spine falls in: the rig's walls and parts, and its deck (`spineEnv`). */
  space: { planes: ropeTypes.Plane[]; solids: ropeTypes.Solid[] };
  pose: cablerig3dTypes.Pose;
  vel: Vector3;
  phase: Phase;
  t: number;
  /** A slide's start (its engage's share), and what is left of the spring's way when the slide in began. */
  from: number;
  off: Vector3;
  /** The socket the plug lines up with now (the rig's own, or one of its `alts`), and its `connectCable` port. */
  seat: cablerig3dTypes.Seat;
  port: string | undefined;
  /** The plug's model in the pivot, and what built it (a socket of another size takes a plug of its own). */
  plug: threeTypes.Object3D;
  build: cablerig3dTypes.CableRig['model'];
  spine?: Rope;
  blend?: { a: ropeTypes.V3[][]; b: ropeTypes.V3[][] };
}

/** What the hand reads of the game: which cables are plugged in (a game's cable, or a lead the stage adds: Build my PC's front-panel leads). */
export interface HandSnap {
  cables: readonly { id: string; connected: boolean }[];
}

export interface HandHost {
  machine(): Machine3D | null;
  snapshot(): HandSnap | null;
  toast(text: string, cx: number, cy: number): void;
  /** Where a plug in or out goes (the game's store by default; Build my PC has its own game and passes its own). */
  connect?(id: string, port?: string): void;
  disconnect?(id: string): void;
}

/** A scripted step (Build my PC): the hand pulls a plug out and lets it fall, or carries a loose plug to its socket and pushes it in, with no pointer. */
interface Auto {
  dir: 'out' | 'in';
  /** The plug's place and turn when the carry began (set at the first held frame). */
  from?: Vector3;
  fromQ?: Quaternion;
  t: number;
  speed: number;
  done: (ok: boolean) => void;
}

/**
 * A cable run out of its hole or taken back into it (Build my PC, `cablerig3d.ts` "the reel"). `in`: run out to its socket, pushed in; `loose`: run out to
 * where it lies; `out`: taken back from where it lies, and gone (its part is leaving).
 */
interface Reel {
  rig: cablerig3dTypes.CableRig;
  exits: ropeTypes.RopeEnd[];
  pivot: Group;
  sleeve: Sleeve;
  mesh: Mesh;
  mode: 'in' | 'loose' | 'out';
  /** Each strand's path to the end of the run, and the plug's pose there. */
  path: ropeTypes.V3[][];
  end: cablerig3dTypes.Pose;
  /** Seconds into the run (at the job's pace), the run's seconds, the push-in's, and the share of the way where the push-in starts. */
  t: number;
  run: number;
  push: number;
  pre: number;
  speed: number;
  /** Seconds the plug has stood home, waiting for the sim to take it. */
  waited: number;
  pushed: boolean;
  done: (ok: boolean) => void;
}

/** Seconds of a scripted pull (against the latch), a lift away from the socket, a carry to a socket; how far (as a share of the plug's engage) a lifted plug goes. */
const AUTO_PULL_S = 0.3,
  AUTO_LIFT_S = 0.3,
  AUTO_CARRY_S = 0.4,
  AUTO_LIFT = 3.2;

const V = (p: ropeTypes.V3) => new Vector3(p[0], p[1], p[2]);
const T = (v: Vector3): ropeTypes.V3 => [v.x, v.y, v.z];
const ID = new Quaternion();
/** The sleeve of a held or reeled cable: its segments along, and its sides (a plain jacket takes fewer). */
const sleeveSize = (rig: cablerig3dTypes.CableRig) => ({
  samples: samplesFor(rig.n),
  radial: rig.look.accent ? 14 : 10,
});

export class PlugHand {
  readonly root = new Group();
  private live: Live | null = null;
  /** The pointer, where it pressed, and the scene id under it (the backdrops too). */
  private px = 0;
  private py = 0;
  private sx = 0;
  private sy = 0;
  private over: string | null = null;
  private snapped = false;
  /** The built cable hidden while the hand holds it. */
  private hidden: threeTypes.Object3D | null = null;
  private readonly ray = new Raycaster();
  private readonly plane = new Plane();

  private auto: Auto | null = null;
  private reel: Reel | null = null;

  constructor(
    private readonly host: HandHost,
    private readonly canvas: HTMLCanvasElement,
  ) {}

  private plugIn_(id: string, port?: string): void {
    (this.host.connect ?? connectCable)(id, port);
  }
  private plugOut_(id: string): void {
    (this.host.disconnect ?? disconnectCable)(id);
  }

  /** Pull a seated plug out by itself, lift it clear and let it fall on its cable. Resolves true when it lies loose, false when it cannot (no rig, not seated) or is cancelled. */
  pullOut(kind: string, speed = 1): Promise<boolean> {
    const s = this.host.snapshot();
    if (!s?.cables.find((c) => c.id === kind)?.connected) {
      return Promise.resolve(false);
    }
    return this.script(kind, 'out', speed);
  }

  /** Carry a loose plug to its socket and push it in. Resolves true when it is seated, false when it cannot (no rig, nothing takes it) or is cancelled. */
  plugIn(kind: string, speed = 1): Promise<boolean> {
    if (!this.host.machine()?.rig(kind)?.canSeat) {
      return Promise.resolve(false);
    }
    return this.script(kind, 'in', speed);
  }

  private script(kind: string, dir: 'out' | 'in', speed: number): Promise<boolean> {
    this.cancel();
    return new Promise((resolve) => {
      if (!this.grab(kind, 0, 0)) {
        resolve(false);
        return;
      }
      this.auto = { dir, t: 0, speed, done: resolve };
    });
  }

  /**
   * Run a cable out of its hole (a part just went in, and its cable with it): the plug comes out small, travels along the path its cable will have, and
   * (`plug`) is pushed home at its socket, or (not `plug`) comes to rest where it lies. Resolves true when it is plugged (when it lies), false when it
   * cannot (no rig, nothing takes the plug, the game refuses) or is cancelled: the built cable stands as it is then.
   */
  feed(kind: string, plug: boolean, speed = 1): Promise<boolean> {
    const rig = this.host.machine()?.rig(kind);
    if (!rig || (plug && !rig.canSeat)) {
      return Promise.resolve(false);
    }
    return this.startReel(kind, plug ? 'in' : 'loose', speed);
  }

  /** Take a loose cable back into its hole along the way it lies (its part is leaving): it is gone, the built cable stays hidden. Resolves true when done, false when it cannot (no rig, still plugged). */
  stow(kind: string, speed = 1): Promise<boolean> {
    if (!this.host.machine()?.rig(kind) || this.host.snapshot()?.cables.find((c) => c.id === kind)?.connected) {
      return Promise.resolve(false);
    }
    return this.startReel(kind, 'out', speed);
  }

  private startReel(kind: string, mode: Reel['mode'], speed: number): Promise<boolean> {
    this.cancel();
    return new Promise((resolve) => {
      const m = this.host.machine(),
        rig = m?.rig(kind);
      if (!m || !rig) {
        resolve(false);
        return;
      }
      const model = rig.model();
      model.root.traverse((o) => {
        seeThrough(o);
      });
      // (a plug that goes in runs the path of the cable seated, a loose one the path it lies in: the run ends as the built cable stands)
      let path: ropeTypes.V3[][], end: cablerig3dTypes.Pose;
      if (mode === 'in') {
        path = rig.seated(model.strands);
        end = { at: [...rig.seat.at], q: new Quaternion() };
      } else {
        const l = looseState(rig, model.strands, m.rest.get(kind));
        path = l.strands;
        end = { at: [...l.rest.pose.at], q: l.rest.pose.q.clone() };
      }
      const len = path.reduce((s, p) => s + lengthOf(p), 0) / Math.max(1, path.length);
      const sleeve = new Sleeve(path.length, rig.look.r, sleeveSize(rig));
      const mesh = seeThrough(place(new Mesh(sleeve.geometry, sleeveMat(rig.look.base, rig.look.accent))));
      mesh.userData['live'] = true;
      const pivot = pivotOf(rig.seat, model.root, end);
      this.root.add(pivot, mesh);
      this.reel = {
        rig,
        exits: model.strands,
        pivot,
        sleeve,
        mesh,
        mode,
        path,
        end,
        t: 0,
        run: reelTime(len),
        push: mode === 'in' ? insertTime(rig.engage) : 0,
        pre: mode === 'in' ? Math.max(0, 1 - rig.engage / Math.max(1, len)) : 1,
        speed,
        waited: 0,
        pushed: false,
        done: resolve,
      };
      this.hide(true);
      this.drawReel(this.reel, mode === 'out' ? 1 : 0);
    });
  }

  /** Stop a scripted step at once (the stage closed): the cable goes back to the built one. */
  cancel(): void {
    const a = this.auto;
    this.auto = null;
    this.finish();
    this.endReel(false);
    a?.done(false);
  }

  /** The cable held now (also while it slides in, falls or hands back, or is run out or taken back), or null. */
  get kind(): string | null {
    return this.live?.rig.id ?? this.reel?.rig.id ?? null;
  }

  /** Take hold of a cable's plug (false: it has no rig, as the LAN lead). A seated plug is pulled; a loose one is held at once. */
  grab(kind: string, cx: number, cy: number): boolean {
    this.finish();
    this.endReel(false);
    const m = this.host.machine(),
      rig = m?.rig(kind),
      s = this.host.snapshot();
    if (!m || !rig || !s) {
      return false;
    }
    const seated = rig.canSeat && Boolean(s.cables.find((c) => c.id === kind)?.connected),
      model = rig.model();
    model.root.traverse((o) => {
      seeThrough(o);
    });
    const home = rig.seated(model.strands),
      lengths = home.map(lengthOf);
    let start: ropeTypes.V3[][], pose: cablerig3dTypes.Pose;
    if (seated) {
      start = home;
      pose = { at: [...rig.seat.at], q: new Quaternion() };
    } else {
      const l = looseState(rig, model.strands, m.rest.get(kind));
      start = l.strands;
      pose = { at: [...l.rest.pose.at], q: l.rest.pose.q.clone() };
    }
    const ropes = rig.fixed.map(
      (a, i) =>
        new Rope(
          {
            a,
            b: exitAt(model.strands[i]!, rig.seat, pose),
            length: lengths[i]!,
            r: rig.look.r,
            stiff: rig.stiff,
            n: rig.n,
            lead: rig.lead,
            ...rig.env,
          },
          { live: true, start: resample(start[i]!, rig.n) },
        ),
    );
    const sleeve = new Sleeve(ropes.length, rig.look.r, sleeveSize(rig));
    const mesh = seeThrough(place(new Mesh(sleeve.geometry, sleeveMat(rig.look.base, rig.look.accent))));
    mesh.userData['live'] = true;
    sleeve.update(ropes.map((r) => r.points()));
    const pivot = pivotOf(rig.seat, model.root, pose);
    this.root.add(pivot, mesh);
    const space = spineEnv(rig);
    this.live = {
      rig,
      exits: model.strands,
      pivot,
      sleeve,
      mesh,
      ropes,
      lengths,
      free: freedom(rig, model.strands, lengths),
      space,
      pose,
      vel: new Vector3(),
      phase: seated ? 'pull' : 'held',
      t: 0,
      from: 0,
      off: new Vector3(),
      seat: rig.seat,
      port: rig.port,
      plug: model.root,
      build: rig.model,
    };
    this.px = this.sx = cx;
    this.py = this.sy = cy;
    this.over = null;
    this.snapped = false;
    this.hide(true);
    return true;
  }

  move(cx: number, cy: number, over: string | null): void {
    this.px = cx;
    this.py = cy;
    this.over = over;
  }

  /** Let go: a plug pulled but not out slides back in; one in the snap zone slides in; any other falls on its cable. */
  release(cx: number, cy: number, cancelled: boolean): void {
    const l = this.live;
    if (!l) {
      return;
    }
    this.px = cx;
    this.py = cy;
    if (l.phase === 'pull') {
      l.phase = 'reseat';
      l.t = 0;
      l.from = V(l.pose.at).sub(V(l.seat.at)).dot(V(l.seat.axis)) / l.rig.engage;
      return;
    }
    if (l.phase !== 'held') {
      return;
    }
    if (!cancelled && this.snapped) {
      l.phase = 'insert';
      l.t = 0;
      l.off = V(l.pose.at).sub(this.preSeat(l));
      return;
    }
    if (!cancelled && !l.rig.canSeat) {
      this.host.toast('No card takes this lead: install a graphics card first.', cx, cy);
    }
    this.fall(l);
  }

  /** The text by the pointer, and whether a drop now plugs in. */
  label(): { text: string; ok: boolean } | null {
    const l = this.live;
    if (!l) {
      return null;
    }
    if (l.phase === 'pull') {
      return { text: `Pull it out of ${l.rig.name}`, ok: false };
    }
    if (!l.rig.canSeat) {
      return { text: 'No card takes this lead', ok: false };
    }
    return this.snapped
      ? { text: `Let go to plug into ${l.rig.name}`, ok: true }
      : { text: `Plug into ${l.rig.name}`, ok: false };
  }

  /** The ids to outline: what takes the held plug. */
  targets(): string[] {
    const l = this.live;
    return l?.phase === 'held' && l.rig.canSeat && l.rig.target ? [l.rig.target] : [];
  }

  frame(dt: number, cam: threeTypes.PerspectiveCamera): void {
    if (this.reel) {
      this.reelFrame(this.reel, dt);
      return;
    }
    const l = this.live;
    if (!l) {
      return;
    }
    this.hide(true);
    const { rig } = l;
    l.t += dt;
    switch (l.phase) {
      case 'pull': {
        const a = this.auto,
          ease = a ? Math.min(1, (l.t * a.speed) / AUTO_PULL_S) : 0;
        const p = pullOffset(
          a ? POP_PX * (ease * ease * (3 - 2 * ease)) : Math.hypot(this.px - this.sx, this.py - this.sy),
        );
        if (p.popped) {
          // the loose cable the sim's answer builds (hidden while held) takes the strands as they are, so nothing hangs again
          this.host.machine()?.rest.set(rig.id, this.restOf(l));
          this.plugOut_(rig.id);
          l.phase = 'held';
          l.t = 0;
          this.hold(l, dt, cam);
        } else {
          this.slide(l, p.out, 1);
        }
        break;
      }
      case 'reseat': {
        const u = Math.min(1, l.t / RESEAT_S);
        this.slide(l, l.from * (1 - u) * (1 - u), 1);
        if (u >= 1) {
          this.blendTo(l, rig.seated(l.exits));
        }
        break;
      }
      case 'held': {
        this.hold(l, dt, cam);
        break;
      }
      case 'insert': {
        const dur = insertTime(rig.engage);
        this.slide(l, insertOffset(l.t, dur), Math.max(0, 1 - l.t / dur));
        if (l.t >= dur + CLICK_S) {
          this.plugIn_(rig.id, l.port);
          l.phase = 'wait';
          l.t = 0;
        }
        break;
      }
      case 'wait': {
        this.slide(l, 0, 0);
        if (this.host.snapshot()?.cables.find((c) => c.id === rig.id)?.connected) {
          this.host.machine()?.rest.delete(rig.id);
          this.blendTo(l, rig.seated(l.exits));
        } else if (l.t > CONFIRM_S) {
          l.phase = 'eject';
          l.t = 0;
        }
        break;
      }
      case 'eject': {
        const u = Math.min(1, l.t / RESEAT_S);
        this.slide(l, u * (2 - u), 0);
        if (u >= 1) {
          this.fall(l);
        }
        break;
      }
      case 'fall': {
        const sp = l.spine!;
        // (a scripted fall keeps the job's pace; it lasts until the cable rests: a cable handed over in the air stays in the air)
        sp.step(this.auto ? Math.ceil(STEPS * this.auto.speed) : STEPS);
        // the plug turns the least way that lines its cable up with the cable's tip, so it keeps its roll as it falls
        const tip = sp.tip(),
          m = middle(l.exits),
          out = V(m.dir).applyQuaternion(l.pose.q);
        const q = new Quaternion().slerp(
          new Quaternion().setFromUnitVectors(out, V(tip.dir).negate().normalize()).multiply(l.pose.q),
          l.free,
        );
        l.pose = {
          at: looseAt(rig, l.exits, l.lengths, {
            at: T(V(tip.at).sub(V(m.at).sub(V(rig.seat.at)).applyQuaternion(q))),
            q,
          }),
          q,
        };
        if (sp.resting || l.t > FALL_MAX_S) {
          // the built cable lies just as the held one does, loose: hand over at once (a cable left as it was built stood seated for a frame)
          setPose(l.pivot, l.pose);
          const mc = this.host.machine();
          if (mc) {
            mc.rest.set(rig.id, this.restOf(l));
            mc.setCable(rig.id, false);
          }
          this.finish();
          return;
        }
        break;
      }
      case 'blend': {
        const u = Math.min(1, l.t / BLEND_S),
          k = u * u * (3 - 2 * u),
          { a, b } = l.blend!;
        l.sleeve.update(
          a.map((s, i) =>
            s.map((p, j) => {
              const q = b[i]![j]!;
              return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k] as ropeTypes.V3;
            }),
          ),
        );
        if (u >= 1) {
          this.finish();
        }
        return;
      }
    }
    // the strands follow the plug
    setPose(l.pivot, l.pose);
    l.ropes.forEach((r, i) => {
      r.setEnds(rig.fixed[i]!, exitAt(l.exits[i]!, rig.seat, l.pose));
      r.step(STEPS);
    });
    l.sleeve.update(l.ropes.map((r) => r.points()));
  }

  /** One frame of a cable run out or taken back: how far along it is, then the plug (at its size) and the strands drawn there. */
  private reelFrame(r: Reel, dt: number): void {
    this.hide(true);
    r.t += dt * r.speed;
    const total = r.run + r.push;
    // (a cable taken back goes the way it was run, so with the same ease)
    const k = r.mode === 'out' ? 1 - reelShare(r.t, r.run, 0, 1) : reelShare(r.t, r.run, r.push, r.pre);
    this.drawReel(r, k);
    if (r.mode === 'out') {
      if (r.t >= total) {
        this.endReel(true);
      }
      return;
    }
    if (r.t < total) {
      return;
    }
    if (r.mode === 'loose') {
      this.endReel(true);
      return;
    }
    // home: the sim takes the plug (it answers at once in Build my PC's own game; the main game's takes a moment)
    if (!r.pushed) {
      r.pushed = true;
      this.plugIn_(r.rig.id, r.rig.port);
    }
    r.waited += dt;
    if (this.host.snapshot()?.cables.find((c) => c.id === r.rig.id)?.connected) {
      this.endReel(true);
    } else if (r.waited > CONFIRM_S) {
      this.endReel(false);
    }
  }

  /** The cable `k` of the way along its run: the plug and the strands. */
  private drawReel(r: Reel, k: number): void {
    const z = reelAt(r.rig, r.exits, r.path, r.end, k);
    setPose(r.pivot, z.pose);
    r.pivot.scale.setScalar(Math.max(1e-3, z.size));
    r.pivot.visible = z.size > 0.02;
    // (a strand with no length shows no tube: a ring of vertices on one point has no way to face)
    r.mesh.visible = k > 0.004;
    if (r.mesh.visible) {
      r.sleeve.update(z.strands);
    }
  }

  /** The run is over: the built cable shows as it stands (a cable taken back stays hidden: its part is leaving and the machine is built again without it). `ok`: it did what it was asked. */
  private endReel(ok: boolean): void {
    const r = this.reel;
    if (!r) {
      return;
    }
    this.reel = null;
    const m = this.host.machine(),
      { id } = r.rig;
    if (m) {
      if (r.mode === 'out') {
        m.rest.delete(id);
        m.holdBack([id]);
      } else {
        m.letRun([id]);
        // (a plug the sim took: the built cable stands seated, not as it lay loose before)
        if (r.mode === 'in' && ok) {
          m.rest.delete(id);
          m.setCable(id, true);
        }
      }
    }
    this.hideCable(id, r.mode === 'out' && ok);
    this.hidden = null;
    this.root.remove(r.pivot, r.mesh);
    disposeTree(r.pivot);
    disposeTree(r.mesh);
    r.done(ok);
  }

  /** The point in front of the socket where a plug lines up before it slides in. */
  private preSeat(l: Live, seat: cablerig3dTypes.Seat = l.seat): Vector3 {
    return V(seat.at).addScaledVector(V(seat.axis), l.rig.engage);
  }

  /**
   * Held: the plug on its spring toward the pointer, riding over what is under it (a part, the board, the desk), so it never sinks behind the
   * parts it passes or into the tray however slanted the view. Off the walls it goes on at its height over the deck.
   */
  private hold(l: Live, dt: number, cam: threeTypes.PerspectiveCamera) {
    if (this.auto) {
      this.autoHold(l, dt);
      return;
    }
    const { rig } = l,
      r = this.canvas.getBoundingClientRect(),
      up = V(rig.deck.n);
    this.ray.setFromCamera(
      new Vector2(((this.px - r.left) / r.width) * 2 - 1, -((this.py - r.top) / r.height) * 2 + 1),
      cam,
    );
    const on = hover(T(this.ray.ray.origin), T(this.ray.ray.direction), l.space, CLEAR, rig.deck.n);
    const goal = on
      ? V(on)
      : (this.ray.ray.intersectPlane(this.plane.setFromNormalAndCoplanarPoint(up, V(l.pose.at)), new Vector3()) ??
        V(l.pose.at));
    // how near the pointer is to the socket, on screen
    // (the point in front of the mouth, or the mouth itself: a pointer on the socket you see is near it, whichever way the socket faces)
    const far = (q: Vector3) => {
      const s = q.clone().project(cam);
      return s.z < 1
        ? Math.hypot(this.px - (r.left + ((s.x + 1) / 2) * r.width), this.py - (r.top + ((1 - s.y) / 2) * r.height))
        : Infinity;
    };
    // (of the rig's sockets, the one nearest the pointer takes the plug; it keeps its choice while it is snapped)
    const dist = (s: cablerig3dTypes.Seat) => Math.min(far(this.preSeat(l, s)), far(V(s.at)));
    if (!this.snapped && rig.alts?.length) {
      const all: { seat: cablerig3dTypes.Seat; port: string | undefined; build: cablerig3dTypes.CableRig['model'] }[] =
        [
          { seat: rig.seat, port: rig.port, build: rig.model },
          ...rig.alts.map((a) => ({
            seat: { at: a.at, axis: rig.seat.axis },
            port: a.port,
            build: a.model ?? rig.model,
          })),
        ];
      const best = all.reduce((a, b) => (dist(b.seat) < dist(a.seat) ? b : a));
      if (best.build !== l.build) {
        this.swap(l, best.build);
      }
      l.seat = best.seat;
      l.port = best.port;
    }
    const pre = this.preSeat(l),
      near = dist(l.seat);
    this.snapped = rig.canSeat && (near <= SNAP_PX || (Boolean(rig.target) && this.over === rig.target));
    const w = this.snapped ? 1 : rig.canSeat ? snapWeight(near) : 0;
    // its turn: hanging along its cable (which leaves it along the deck toward its grommet, not down through the board), squared to the socket
    // as it comes near
    const fixed = V(middle(rig.fixed).at),
      m = middle(l.exits),
      toward = fixed.clone().sub(V(l.pose.at)).projectOnPlane(up);
    const back = (toward.lengthSq() > 1 ? toward.normalize() : new Vector3(0, -1, 0))
      .add(new Vector3(0, 0.7, 0))
      .normalize();
    const turn = new Quaternion().slerp(new Quaternion().setFromUnitVectors(V(m.dir), back), l.free * (1 - w));
    if (this.snapped) {
      goal.copy(pre);
    }
    // it goes only as far as its cable reaches (all of it at the socket, which its seated length reaches), at its height over the deck, and over
    // the parts in its way
    const reach = () =>
      goal.copy(V(withinCable(rig, l.exits, l.lengths, T(goal), turn, this.snapped ? 1 : REACH, rig.deck.n)));
    reach();
    if (!this.snapped) {
      goal.copy(V(keepClear(T(goal), l.space, CLEAR)));
      reach();
    }
    const p = l.pose.at;
    for (let j = 0; j < 3; j++) {
      const [x, v] = springStep(p[j]!, l.vel.getComponent(j), goal.getComponent(j), OMEGA, dt);
      p[j] = x;
      l.vel.setComponent(j, v);
    }
    l.pose.q.slerp(turn, 1 - Math.exp(-dt * 14));
  }

  /**
   * A scripted hold (no pointer): out, the plug rises straight out of its socket along its axis, hanging more and more by its cable, then falls;
   * in, it is carried over an arc from where it lies to the point in front of its socket, squares up, then slides in as a dropped plug does.
   * The spring, the reach of the cable and the clearance are the player's own, so the cable never stretches or goes through a part.
   */
  private autoHold(l: Live, dt: number) {
    const a = this.auto!,
      { rig } = l,
      up = V(rig.deck.n),
      pre = this.preSeat(l);
    a.t += dt * a.speed;
    const out = a.dir === 'out',
      span = out ? AUTO_LIFT_S : AUTO_CARRY_S,
      u = Math.min(1, a.t / span),
      e = u * u * (3 - 2 * u);
    let goal: Vector3, w: number;
    if (out) {
      goal = pre.clone().addScaledVector(V(l.seat.axis), rig.engage * AUTO_LIFT * e);
      w = 1 - e;
    } else {
      a.from ??= V(l.pose.at);
      goal = a.from
        .clone()
        .lerp(pre, e)
        .addScaledVector(up, Math.sin(Math.PI * u) * rig.engage * 0.6);
      w = e;
    }
    // its turn: hanging along its cable, squared to the socket as it comes near (as `hold`)
    const fixed = V(middle(rig.fixed).at),
      m = middle(l.exits),
      toward = fixed.clone().sub(V(l.pose.at)).projectOnPlane(up);
    const back = (toward.lengthSq() > 1 ? toward.normalize() : new Vector3(0, -1, 0))
      .add(new Vector3(0, 0.7, 0))
      .normalize();
    const turn = new Quaternion().slerp(new Quaternion().setFromUnitVectors(V(m.dir), back), l.free * (1 - w));
    const reach = (share: number) =>
      goal.copy(V(withinCable(rig, l.exits, l.lengths, T(goal), turn, share, rig.deck.n)));
    reach(!out && u >= 1 ? 1 : REACH);
    if (!out && u < 1) {
      goal.copy(V(keepClear(T(goal), l.space, CLEAR)));
      reach(REACH);
    }
    const p = l.pose.at;
    for (let j = 0; j < 3; j++) {
      const [x, v] = springStep(p[j]!, l.vel.getComponent(j), goal.getComponent(j), OMEGA, dt);
      p[j] = x;
      l.vel.setComponent(j, v);
    }
    l.pose.q.slerp(turn, 1 - Math.exp(-dt * 14));
    if (out && a.t >= AUTO_LIFT_S + 0.04) {
      this.fall(l);
    } else if (!out && a.t >= AUTO_CARRY_S + 0.04) {
      this.snapped = true;
      l.phase = 'insert';
      l.t = 0;
      l.off = V(l.pose.at).sub(pre);
    }
  }

  /** Put the plug a socket takes in the hand (in the rig's seat, as every model is built): its model and its strands' exits. */
  private swap(l: Live, build: cablerig3dTypes.CableRig['model']) {
    const m = build(),
      inner = l.plug.parent!;
    m.root.traverse((o) => {
      seeThrough(o);
    });
    inner.remove(l.plug);
    disposeTree(l.plug);
    inner.add(m.root);
    l.plug = m.root;
    l.build = build;
    l.exits = m.strands;
    l.free = freedom(l.rig, m.strands, l.lengths);
  }

  /** On the socket's axis, `out` of its engage from the mouth, square to it; `left` of the spring's way at the slide's start still to close. */
  private slide(l: Live, out: number, left: number) {
    const at = V(l.seat.at)
      .addScaledVector(V(l.seat.axis), l.rig.engage * out)
      .addScaledVector(l.off, left);
    l.pose.at = T(at);
    l.pose.q.slerp(ID, left > 0 ? 0.35 : 1);
    l.vel.set(0, 0, 0);
  }

  /** Let the plug go: its cable's middle strand becomes a spine with a free end, the plug hangs at its tip. */
  private fall(l: Live) {
    const { rig } = l,
      pts = l.ropes.map((r) => r.points()),
      { n } = rig;
    const mean = Array.from({ length: n }, (_, j) =>
      pts.reduce<ropeTypes.V3>(
        (s, p) =>
          [s[0] + p[j]![0] / pts.length, s[1] + p[j]![1] / pts.length, s[2] + p[j]![2] / pts.length] as ropeTypes.V3,
        [0, 0, 0],
      ),
    );
    l.spine = new Rope(
      {
        a: middle(rig.fixed),
        b: null,
        length: spineLength(rig, l.exits, l.lengths),
        r: rig.look.r,
        stiff: rig.stiff,
        n,
        lead: rig.lead,
        ...l.space,
      },
      { live: true, start: mean },
    );
    l.phase = 'fall';
    l.t = 0;
    l.vel.set(0, 0, 0);
  }

  /** The plug's place and its strands as they are now. */
  private restOf(l: Live): cablerig3dTypes.Rest {
    return { pose: { at: [...l.pose.at], q: l.pose.q.clone() }, strands: l.ropes.map((r) => r.points()) };
  }

  /** Ease the strands from where they are to the cable Machine3D builds, then hand over to it. */
  private blendTo(l: Live, to: ropeTypes.V3[][]) {
    setPose(l.pivot, l.pose);
    l.blend = { a: l.ropes.map((r) => r.points()), b: to.map((s) => resample(s, l.rig.n)) };
    l.phase = 'blend';
    l.t = 0;
  }

  /** Hand the cable back to the built one. */
  private finish() {
    const l = this.live;
    if (!l) {
      return;
    }
    // (a plug the sim took: the built cable stands seated now, not as it lay loose before the hand took it)
    const mc = this.host.machine();
    if (mc && this.host.snapshot()?.cables.find((c) => c.id === l.rig.id)?.connected) {
      mc.setCable(l.rig.id, true);
    }
    this.hide(false);
    this.live = null;
    this.hidden = null;
    this.root.remove(l.pivot, l.mesh);
    disposeTree(l.pivot);
    disposeTree(l.mesh);
    const a = this.auto;
    if (a) {
      this.auto = null;
      // (a plug the sim refused falls back loose: the step did not seat it)
      a.done(a.dir === 'out' || Boolean(this.host.snapshot()?.cables.find((c) => c.id === l.rig.id)?.connected));
    }
  }

  /** Hide the built cable while the hand holds it (it may be built again meanwhile: a plug in or out), or show it again. */
  private hide(hide: boolean) {
    const id = this.live?.rig.id ?? this.reel?.rig.id;
    if (id) {
      this.hideCable(id, hide);
    }
  }

  /** `hide` for the built cable `id`. A cable the stage holds back (`Machine3D.holdBack`) stays hidden. */
  private hideCable(id: string, hide: boolean) {
    const m = this.host.machine();
    if (!m) {
      return;
    }
    let under = false;
    for (let p: threeTypes.Object3D | null = this.hidden; p; p = p.parent) {
      if (p === m.root) {
        under = true;
        break;
      }
    }
    if (!under) {
      this.hidden = m.cableGroup(id) ?? findById(m.root, `cable.${id}`);
    }
    for (const c of this.hidden?.children ?? []) {
      if (c.userData['rig']) {
        c.visible = !hide && !m.isHeldBack(id);
      }
    }
  }
}
