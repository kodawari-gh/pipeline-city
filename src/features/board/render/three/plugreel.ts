// A cable run out of its hole or taken back into it by the hand (plughand3d.ts; cablerig3d.ts "the reel").
import { lengthOf } from '@/core/render/three/rope';
import type * as ropeTypes from '@/core/render/three/rope';
import { pivotOf, reelAt, setPose } from './cablerig3d';
import type * as cablerig3dTypes from './cablerig3d';
import type { Machine3D } from './machine3d';
import {
  CONFIRM_S,
  cableMesh,
  ghosted,
  hideCable,
  hideHeld,
  isPlugged,
  lying,
  removeDrawn,
  seatedPose,
  sendPlug,
} from './plughandcore';
import type * as handTypes from './plughandtypes';
import { insertTime, reelShare, reelTime } from './plugmotion';

/** What is asked of a run. */
interface Job {
  kind: string;
  mode: handTypes.Reel['mode'];
  speed: number;
  done: handTypes.Reel['done'];
}

function meanLength(path: ropeTypes.V3[][]): number {
  let sum = 0;
  for (const p of path) {
    sum += lengthOf(p);
  }
  return sum / Math.max(1, path.length);
}

/** The run's seconds, the push-in's, and the share of the way where the push-in starts. */
function timing(
  rig: cablerig3dTypes.CableRig,
  path: ropeTypes.V3[][],
  mode: Job['mode'],
): { run: number; push: number; pre: number } {
  const len = meanLength(path),
    run = reelTime(len);
  if (mode !== 'in') {
    return { run, push: 0, pre: 1 };
  }
  return { run, push: insertTime(rig.engage), pre: Math.max(0, 1 - rig.engage / Math.max(1, len)) };
}

/** The cable `k` of the way along its run: the plug and the strands. */
function drawReel(r: handTypes.Reel, k: number): void {
  const z = reelAt(r.rig, r.exits, { strands: r.path, end: r.end, f: k });
  setPose(r.pivot, z.pose);
  r.pivot.scale.setScalar(Math.max(1e-3, z.size));
  r.pivot.visible = z.size > 0.02;
  // (a strand with no length shows no tube: a ring of vertices on one point has no way to face)
  r.mesh.visible = k > 0.004;
  if (r.mesh.visible) {
    r.sleeve.update(z.strands);
  }
}

/** Start a run of a cable (false: it has no rig). */
export function beginReel(h: handTypes.HandState, { kind, mode, speed, done }: Job): boolean {
  const m = h.host.machine(),
    rig = m?.rig(kind);
  if (!m || !rig) {
    return false;
  }
  const model = ghosted(rig.model());
  // (a plug that goes in runs the path of the cable seated, a loose one the path it lies in: the run ends as the built cable stands)
  const stand =
    mode === 'in'
      ? { strands: rig.seated(model.strands), pose: seatedPose(rig) }
      : lying(rig, model.strands, m.rest.get(kind));
  const path = stand.strands,
    end = stand.pose,
    { sleeve, mesh } = cableMesh(rig, path.length),
    pivot = pivotOf(rig.seat, model.root, end);
  h.root.add(pivot, mesh);
  const reel: handTypes.Reel = {
    rig,
    exits: model.strands,
    pivot,
    sleeve,
    mesh,
    mode,
    path,
    end,
    t: 0,
    ...timing(rig, path, mode),
    speed,
    waited: 0,
    pushed: false,
    done,
  };
  h.reel = reel;
  hideHeld(h, true);
  drawReel(reel, mode === 'out' ? 1 : 0);
  return true;
}

/** Leave the built cable as the run ended. */
function settle(m: Machine3D, r: handTypes.Reel, ok: boolean): void {
  const { id } = r.rig;
  if (r.mode === 'out') {
    m.rest.delete(id);
    m.holdBack([id]);
    return;
  }
  m.letRun([id]);
  // (a plug the sim took: the built cable stands seated, not as it lay loose before)
  if (r.mode === 'in' && ok) {
    m.rest.delete(id);
    m.setCable(id, true);
  }
}

/** The run is over: the built cable shows as it stands (a cable taken back stays hidden: its part is leaving and the machine is built again without it). `ok`: it did what it was asked. */
export function endReel(h: handTypes.HandState, ok: boolean): void {
  const r = h.reel;
  if (!r) {
    return;
  }
  h.reel = null;
  const m = h.host.machine();
  if (m) {
    settle(m, r, ok);
  }
  hideCable(h, r.rig.id, r.mode === 'out' && ok);
  h.hidden = null;
  removeDrawn(h, r);
  r.done(ok);
}

/** Home: the sim takes the plug (it answers at once in Build my PC's own game; the main game's takes a moment). */
function awaitSeat(h: handTypes.HandState, r: handTypes.Reel, dt: number): void {
  if (!r.pushed) {
    r.pushed = true;
    sendPlug(h.host, r.rig.id, r.rig.port);
  }
  r.waited += dt;
  if (isPlugged(h.host, r.rig.id)) {
    endReel(h, true);
  } else if (r.waited > CONFIRM_S) {
    endReel(h, false);
  }
}

/** One frame of a cable run out or taken back: how far along it is, then the plug (at its size) and the strands drawn there. */
export function reelFrame(h: handTypes.HandState, r: handTypes.Reel, dt: number): void {
  hideHeld(h, true);
  r.t += dt * r.speed;
  // (a cable taken back goes the way it was run, so with the same ease)
  const k = r.mode === 'out' ? 1 - reelShare(r.t, { run: r.run, push: 0, pre: 1 }) : reelShare(r.t, r);
  drawReel(r, k);
  if (r.t < r.run + r.push) {
    return;
  }
  if (r.mode === 'in') {
    awaitSeat(h, r, dt);
  } else {
    endReel(h, true);
  }
}
