// One frame of the hand (plughand3d.ts): the held plug's phase, then its strands after it.
import { Quaternion } from 'three';
import { must } from '@/core/render/must';
import type * as ropeTypes from '@/core/render/three/rope';
import { exitAt, looseAt, middle, setPose } from './cablerig3d';
import type * as cablerig3dTypes from './cablerig3d';
import {
  CONFIRM_S,
  T,
  V,
  blendTo,
  enter,
  fall,
  finish,
  hideHeld,
  isPlugged,
  restOf,
  sendPlug,
  sendUnplug,
  slide,
} from './plughandcore';
import type * as handTypes from './plughandtypes';
import { hold } from './plughold';
import { CLICK_S, POP_PX, insertOffset, insertTime, pullOffset } from './plugmotion';
import { reelFrame } from './plugreel';

/** Seconds: a slide back, the hand-over to the built cable, the longest fall; a scripted pull (against the latch). */
const RESEAT_S = 0.12,
  BLEND_S = 0.3,
  FALL_MAX_S = 3,
  AUTO_PULL_S = 0.3;
/** Rope steps per frame. */
const STEPS = 4;

/** One phase's frame. False: the strands are drawn already, or the hold is over. */
type Run = (h: handTypes.HandState, l: handTypes.Live, step: handTypes.Step) => boolean;

/** How far (px) the plug is pulled: by the pointer, or by a scripted pull's ease. */
function travelOf(h: handTypes.HandState, l: handTypes.Live): number {
  const a = h.auto;
  if (!a) {
    return Math.hypot(h.px - h.sx, h.py - h.sy);
  }
  const ease = Math.min(1, (l.t * a.speed) / AUTO_PULL_S);
  return POP_PX * (ease * ease * (3 - 2 * ease));
}

const pull: Run = (h, l, step) => {
  const p = pullOffset(travelOf(h, l));
  if (!p.popped) {
    slide(l, p.out, 1);
    return true;
  }
  // the loose cable the sim's answer builds (hidden while held) takes the strands as they are, so nothing hangs again
  h.host.machine()?.rest.set(l.rig.id, restOf(l));
  sendUnplug(h.host, l.rig.id);
  enter(l, 'held');
  hold(h, l, step);
  return true;
};

const reseat: Run = (_, l) => {
  const u = Math.min(1, l.t / RESEAT_S);
  slide(l, l.from * (1 - u) * (1 - u), 1);
  if (u >= 1) {
    blendTo(l, l.rig.seated(l.exits));
  }
  return true;
};

const held: Run = (h, l, step) => {
  hold(h, l, step);
  return true;
};

const insert: Run = (h, l) => {
  const dur = insertTime(l.rig.engage);
  slide(l, insertOffset(l.t, dur), Math.max(0, 1 - l.t / dur));
  if (l.t >= dur + CLICK_S) {
    sendPlug(h.host, l.rig.id, l.port);
    enter(l, 'wait');
  }
  return true;
};

const wait: Run = (h, l) => {
  slide(l, 0, 0);
  if (isPlugged(h.host, l.rig.id)) {
    h.host.machine()?.rest.delete(l.rig.id);
    blendTo(l, l.rig.seated(l.exits));
  } else if (l.t > CONFIRM_S) {
    enter(l, 'eject');
  }
  return true;
};

const eject: Run = (_, l) => {
  const u = Math.min(1, l.t / RESEAT_S);
  slide(l, u * (2 - u), 0);
  if (u >= 1) {
    fall(l);
  }
  return true;
};

/** The pose of a plug at its falling spine's tip: turned the least way that lines its cable up with the tip, so it keeps its roll as it falls. */
function tipPose(l: handTypes.Live, tip: ropeTypes.RopeEnd): cablerig3dTypes.Pose {
  const m = middle(l.exits),
    out = V(m.dir).applyQuaternion(l.pose.q),
    along = V(tip.dir).negate().normalize();
  const turn = new Quaternion().setFromUnitVectors(out, along).multiply(l.pose.q),
    q = new Quaternion().slerp(turn, l.free);
  const off = V(m.at).sub(V(l.rig.seat.at)).applyQuaternion(q),
    at = T(V(tip.at).sub(off));
  return { at: looseAt(l.rig, l.exits, { lengths: l.lengths, pose: { at, q } }), q };
}

const falling: Run = (h, l) => {
  const sp = must(l.spine, 'spine');
  // (a scripted fall keeps the job's pace; it lasts until the cable rests: a cable handed over in the air stays in the air)
  sp.step(h.auto ? Math.ceil(STEPS * h.auto.speed) : STEPS);
  l.pose = tipPose(l, sp.tip());
  if (!sp.resting && l.t <= FALL_MAX_S) {
    return true;
  }
  // the built cable lies just as the held one does, loose: hand over at once (a cable left as it was built stood seated for a frame)
  setPose(l.pivot, l.pose);
  const mc = h.host.machine();
  if (mc) {
    mc.rest.set(l.rig.id, restOf(l));
    mc.setCable(l.rig.id, false);
  }
  finish(h);
  return false;
};

/** The point `k` of the way from `p` to `q`. */
const between = (p: ropeTypes.V3, q: ropeTypes.V3, k: number): ropeTypes.V3 => [
  p[0] + (q[0] - p[0]) * k,
  p[1] + (q[1] - p[1]) * k,
  p[2] + (q[2] - p[2]) * k,
];

/** The strands `k` of the way from `a` to `b`. */
function mix(a: ropeTypes.V3[][], b: ropeTypes.V3[][], k: number): ropeTypes.V3[][] {
  return a.map((strand, i) => {
    const to = must(b[i], 'blend strand');
    return strand.map((p, j) => between(p, must(to[j], 'blend point'), k));
  });
}

const blend: Run = (h, l) => {
  const u = Math.min(1, l.t / BLEND_S),
    { a, b } = must(l.blend, 'blend');
  l.sleeve.update(mix(a, b, u * u * (3 - 2 * u)));
  if (u >= 1) {
    finish(h);
  }
  return false;
};

const PHASES: Record<handTypes.Phase, Run> = { pull, reseat, held, insert, wait, eject, fall: falling, blend };

/** The strands follow the plug. */
function follow(l: handTypes.Live): void {
  const { rig } = l;
  setPose(l.pivot, l.pose);
  for (const [i, r] of l.ropes.entries()) {
    const exit = must(l.exits[i], 'strand exit');
    r.setEnds(must(rig.fixed[i], 'fixed end'), exitAt(exit, rig.seat, l.pose));
    r.step(STEPS);
  }
  l.sleeve.update(l.ropes.map((r) => r.points()));
}

export function handFrame(h: handTypes.HandState, { dt, cam }: handTypes.Step): void {
  if (h.reel) {
    reelFrame(h, h.reel, dt);
    return;
  }
  const l = h.live;
  if (!l) {
    return;
  }
  hideHeld(h, true);
  l.t += dt;
  if (PHASES[l.phase](h, l, { dt, cam })) {
    follow(l);
  }
}
