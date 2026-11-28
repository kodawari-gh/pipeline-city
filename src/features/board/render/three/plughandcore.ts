// What every move of the hand shares (plughand3d.ts): the cable it draws, the built cable it hides meanwhile, what it tells the game, and the held
// plug's changes of phase.
import { Mesh, Quaternion, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { connectCable, disconnectCable } from '@/app/store';
import { must } from '@/core/render/must';
import { disposeTree, place } from '@/core/render/three/geometry';
import { findById, seeThrough } from '@/core/render/three/pick';
import { Rope } from '@/core/render/three/rope';
import type * as ropeTypes from '@/core/render/three/rope';
import { Sleeve } from '@/core/render/three/sleeve';
import { samplesFor, sleeveMat } from './cables3d';
import { looseState, middle, resample, setPose, spineLength } from './cablerig3d';
import type * as cablerig3dTypes from './cablerig3d';
import type * as handTypes from './plughandtypes';

/** Seconds the hand waits for the sim to take a plug. */
export const CONFIRM_S = 1.5;

export const V = (p: ropeTypes.V3): Vector3 => new Vector3(p[0], p[1], p[2]);
export const T = (v: threeTypes.Vector3): ropeTypes.V3 => [v.x, v.y, v.z];
const ID = new Quaternion();

/** Whether the game has the cable `id` plugged in. */
export const isPlugged = (host: handTypes.HandHost, id: string): boolean =>
  host.snapshot()?.cables.find((c) => c.id === id)?.connected === true;

/** Tell the game a plug went in (at `port`). */
export function sendPlug(host: handTypes.HandHost, id: string, port?: string): void {
  (host.connect ?? connectCable)(id, port);
}

/** Tell the game a plug came out. */
export function sendUnplug(host: handTypes.HandHost, id: string): void {
  (host.disconnect ?? disconnectCable)(id);
}

type PlugModel = ReturnType<cablerig3dTypes.CableRig['model']>;

/** The model, seen through by the pointer: the plug in the hand does not block what it passes. */
export function ghosted(model: PlugModel): PlugModel {
  model.root.traverse((o) => {
    seeThrough(o);
  });
  return model;
}

/** The sleeve of a held or reeled cable of `strands` strands (its segments along, and its sides: a plain jacket takes fewer), and its mesh. */
export function cableMesh(rig: cablerig3dTypes.CableRig, strands: number): { sleeve: Sleeve; mesh: threeTypes.Mesh } {
  const { r, base, accent } = rig.look,
    radial = accent === undefined || accent === null || accent === '' ? 10 : 14,
    sleeve = new Sleeve(strands, r, { samples: samplesFor(rig.n), radial });
  const built = new Mesh(sleeve.geometry, sleeveMat(base, accent));
  const mesh = seeThrough(place(built));
  mesh.userData['live'] = true;
  return { sleeve, mesh };
}

/** The plug's pose in its socket. */
export const seatedPose = (rig: cablerig3dTypes.CableRig): cablerig3dTypes.Pose => ({
  at: [...rig.seat.at],
  q: new Quaternion(),
});

/** The strands and the plug's pose of a loose cable, as it lies. */
export function lying(
  rig: cablerig3dTypes.CableRig,
  exits: ropeTypes.RopeEnd[],
  rest: cablerig3dTypes.Rest | undefined,
): { strands: ropeTypes.V3[][]; pose: cablerig3dTypes.Pose } {
  const l = looseState(rig, exits, rest);
  return { strands: l.strands, pose: { at: [...l.rest.pose.at], q: l.rest.pose.q.clone() } };
}

/** Take a drawn cable out of the scene. */
export function removeDrawn(h: handTypes.HandState, { pivot, mesh }: handTypes.Drawn): void {
  h.root.remove(pivot, mesh);
  disposeTree(pivot);
  disposeTree(mesh);
}

function isUnder(from: threeTypes.Object3D | null, root: threeTypes.Object3D): boolean {
  for (let p = from; p !== null; p = p.parent) {
    if (p === root) {
      return true;
    }
  }
  return false;
}

/** `hide` for the built cable `id`. A cable the stage holds back (`Machine3D.holdBack`) stays hidden. */
export function hideCable(h: handTypes.HandState, id: string, hide: boolean): void {
  const m = h.host.machine();
  if (!m) {
    return;
  }
  if (!isUnder(h.hidden, m.root)) {
    h.hidden = m.cableGroup(id) ?? findById(m.root, `cable.${id}`);
  }
  for (const c of h.hidden?.children ?? []) {
    if (c.userData['rig'] === true) {
      c.visible = !hide && !m.isHeldBack(id);
    }
  }
}

/** Hide the built cable while the hand holds it (it may be built again meanwhile: a plug in or out), or show it again. */
export function hideHeld(h: handTypes.HandState, hide: boolean): void {
  const id = h.live?.rig.id ?? h.reel?.rig.id;
  if (id !== undefined) {
    hideCable(h, id, hide);
  }
}

/** Hand the held cable back to the built one. */
export function finish(h: handTypes.HandState): void {
  const l = h.live;
  if (!l) {
    return;
  }
  const { id } = l.rig;
  // (a plug the sim took: the built cable stands seated now, not as it lay loose before the hand took it)
  const mc = h.host.machine();
  if (mc && isPlugged(h.host, id)) {
    mc.setCable(id, true);
  }
  hideHeld(h, false);
  h.live = null;
  h.hidden = null;
  removeDrawn(h, l);
  const a = h.auto;
  if (a) {
    h.auto = null;
    // (a plug the sim refused falls back loose: the step did not seat it)
    a.done(a.dir === 'out' || isPlugged(h.host, id));
  }
}

/** The point in front of the socket where a plug lines up before it slides in. */
export function preSeat(l: handTypes.Live, seat: cablerig3dTypes.Seat = l.seat): Vector3 {
  return V(seat.at).addScaledVector(V(seat.axis), l.rig.engage);
}

/** Start a phase of the hold. */
export function enter(l: handTypes.Live, phase: handTypes.Phase): void {
  l.phase = phase;
  l.t = 0;
}

/** Slide in from where the plug is, in front of its socket (`pre`). */
export function startInsert(l: handTypes.Live, pre: threeTypes.Vector3): void {
  enter(l, 'insert');
  l.off = V(l.pose.at).sub(pre);
}

/** On the socket's axis, `out` of its engage from the mouth, square to it; `left` of the spring's way at the slide's start still to close. */
export function slide(l: handTypes.Live, out: number, left: number): void {
  const at = V(l.seat.at)
    .addScaledVector(V(l.seat.axis), l.rig.engage * out)
    .addScaledVector(l.off, left);
  l.pose.at = T(at);
  l.pose.q.slerp(ID, left > 0 ? 0.35 : 1);
  l.vel.set(0, 0, 0);
}

/** The mean of the strands' points: the spine's start. */
function meanStrand(strands: ropeTypes.V3[][], n: number): ropeTypes.V3[] {
  return Array.from({ length: n }, (_, j) => {
    const mean: ropeTypes.V3 = [0, 0, 0];
    for (const strand of strands) {
      const p = must(strand[j], 'strand point');
      mean[0] += p[0] / strands.length;
      mean[1] += p[1] / strands.length;
      mean[2] += p[2] / strands.length;
    }
    return mean;
  });
}

/** Let the plug go: its cable's middle strand becomes a spine with a free end, the plug hangs at its tip. */
export function fall(l: handTypes.Live): void {
  const { rig } = l,
    strands = l.ropes.map((r) => r.points()),
    start = meanStrand(strands, rig.n);
  l.spine = new Rope(
    {
      a: middle(rig.fixed),
      b: null,
      length: spineLength(rig, l.exits, l.lengths),
      r: rig.look.r,
      stiff: rig.stiff,
      n: rig.n,
      lead: rig.lead,
      ...l.space,
    },
    { live: true, start },
  );
  enter(l, 'fall');
  l.vel.set(0, 0, 0);
}

/** The plug's place and its strands as they are now. */
export function restOf(l: handTypes.Live): cablerig3dTypes.Rest {
  return { pose: { at: [...l.pose.at], q: l.pose.q.clone() }, strands: l.ropes.map((r) => r.points()) };
}

/** Ease the strands from where they are to the cable Machine3D builds, then hand over to it. */
export function blendTo(l: handTypes.Live, to: ropeTypes.V3[][]): void {
  setPose(l.pivot, l.pose);
  l.blend = { a: l.ropes.map((r) => r.points()), b: to.map((s) => resample(s, l.rig.n)) };
  enter(l, 'blend');
}
