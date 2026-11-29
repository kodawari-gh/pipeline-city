// The held plug's frame (plughand3d.ts): on its spring toward the pointer (or a scripted step's goal), turned along its cable, squared to a socket
// near it.
import { Quaternion, Vector2, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { must } from '@/core/render/must';
import { disposeTree } from '@/core/render/three/geometry';
import { freedom, middle, withinCable } from './cablerig3d';
import type * as cablerig3dTypes from './cablerig3d';
import { T, V, fall, ghosted, preSeat, startInsert } from './plughandcore';
import type * as handTypes from './plughandtypes';
import { hover, keepClear } from './plughover';
import { SNAP_PX, snapWeight, springStep } from './plugmotion';

/** The spring that carries the plug to the pointer (per second, critically damped). */
const OMEGA = 25;
/** How far a held plug keeps off the parts and the walls (about half a plug), and the share of its cable's reach it may go out to (the rest is
 *  slack: a cable pulled taut over an edge shakes; at its socket it may use all of it). */
const CLEAR = 80,
  REACH = 0.92;
/** Seconds of a scripted lift away from the socket, a carry to a socket; how far (as a share of the plug's engage) a lifted plug goes. */
const AUTO_LIFT_S = 0.3,
  AUTO_CARRY_S = 0.4,
  AUTO_LIFT = 3.2;

/** The camera and the canvas' place on screen. */
interface View {
  cam: threeTypes.PerspectiveCamera;
  box: DOMRect;
}
/** A socket that takes the held plug. */
interface Socket {
  seat: cablerig3dTypes.Seat;
  port: string | undefined;
  build: cablerig3dTypes.CableRig['model'];
}
/** The plug's turn this frame, and the share of its cable's reach it may go out to. */
interface Aim {
  turn: threeTypes.Quaternion;
  share: number;
}

/** The held plug's turn: hanging along its cable (which leaves it along the deck toward its grommet, not down through the board), squared to the
 *  socket as it comes near (`w`, 0 to 1). */
function hangingTurn(l: handTypes.Live, w: number): Quaternion {
  const up = V(l.rig.deck.n),
    fixed = V(middle(l.rig.fixed).at),
    m = middle(l.exits),
    toward = fixed.clone().sub(V(l.pose.at)).projectOnPlane(up);
  const along = toward.lengthSq() > 1 ? toward.normalize() : new Vector3(0, -1, 0);
  const back = along.add(new Vector3(0, 0.7, 0)).normalize();
  const hang = new Quaternion().setFromUnitVectors(V(m.dir), back);
  return new Quaternion().slerp(hang, l.free * (1 - w));
}

/** Bring `goal` within the cable's reach. */
function reach(l: handTypes.Live, goal: threeTypes.Vector3, { turn, share }: Aim): void {
  const at = withinCable(l.rig, l.exits, { lengths: l.lengths, at: T(goal), q: turn, share, n: l.rig.deck.n });
  goal.copy(V(at));
}

/** Bring `goal` over the parts in its way, still within the cable's reach. */
function clearParts(l: handTypes.Live, goal: threeTypes.Vector3, turn: threeTypes.Quaternion): void {
  const clear = keepClear(T(goal), l.space, CLEAR);
  goal.copy(V(clear));
  reach(l, goal, { turn, share: REACH });
}

/** One step of the plug's spring toward `goal` and of its turn toward `turn`. */
function spring(l: handTypes.Live, to: { goal: threeTypes.Vector3; turn: threeTypes.Quaternion }, dt: number): void {
  const p = l.pose.at;
  for (const j of [0, 1, 2] as const) {
    const from = { x: p[j], v: l.vel.getComponent(j) };
    const [x, v] = springStep(from, { goal: to.goal.getComponent(j), w: OMEGA }, dt);
    p[j] = x;
    l.vel.setComponent(j, v);
  }
  l.pose.q.slerp(to.turn, 1 - Math.exp(-dt * 14));
}

/** Where the pointer takes the plug: over what is under it, else on at the plug's height over the deck. */
function pointerGoal(h: handTypes.HandState, l: handTypes.Live, { cam, box }: View): Vector3 {
  const { n } = l.rig.deck,
    x = ((h.px - box.left) / box.width) * 2 - 1,
    y = -((h.py - box.top) / box.height) * 2 + 1;
  h.ray.setFromCamera(new Vector2(x, y), cam);
  const { origin, direction } = h.ray.ray;
  const on = hover({ o: T(origin), d: T(direction) }, l.space, { m: CLEAR, up: n });
  if (on) {
    return V(on);
  }
  const level = h.plane.setFromNormalAndCoplanarPoint(V(n), V(l.pose.at));
  return h.ray.ray.intersectPlane(level, new Vector3()) ?? V(l.pose.at);
}

/** How near (px, on screen) the pointer is to a socket: to the point in front of its mouth, or the mouth itself (a pointer on the socket you see is
 *  near it, whichever way the socket faces). */
function screenDistance(h: handTypes.HandState, l: handTypes.Live, { cam, box }: View) {
  const far = (q: threeTypes.Vector3): number => {
    const s = q.clone().project(cam);
    if (s.z < 1) {
      const x = box.left + ((s.x + 1) / 2) * box.width,
        y = box.top + ((1 - s.y) / 2) * box.height;
      return Math.hypot(h.px - x, h.py - y);
    }
    return Infinity;
  };
  return (seat: cablerig3dTypes.Seat): number => {
    const front = far(preSeat(l, seat));
    return Math.min(front, far(V(seat.at)));
  };
}

/** Put the plug a socket takes in the hand (in the rig's seat, as every model is built): its model and its strands' exits. */
function swap(l: handTypes.Live, build: cablerig3dTypes.CableRig['model']): void {
  const m = build(),
    inner = must(l.plug.parent, 'plug parent');
  ghosted(m);
  inner.remove(l.plug);
  disposeTree(l.plug);
  inner.add(m.root);
  l.plug = m.root;
  l.build = build;
  l.exits = m.strands;
  l.free = freedom(l.rig, m.strands, l.lengths);
}

/** Of the rig's sockets, the one nearest the pointer takes the plug. */
function chooseSocket(l: handTypes.Live, dist: (seat: cablerig3dTypes.Seat) => number): void {
  const { rig } = l;
  let best: Socket = { seat: rig.seat, port: rig.port, build: rig.model };
  for (const a of rig.alts ?? []) {
    const other = { seat: { at: a.at, axis: rig.seat.axis }, port: a.port, build: a.model ?? rig.model };
    if (dist(other.seat) < dist(best.seat)) {
      best = other;
    }
  }
  if (best.build !== l.build) {
    swap(l, best.build);
  }
  l.seat = best.seat;
  l.port = best.port;
}

/** Whether a drop now plugs in (`near`: the pointer's screen distance to the socket); returns how square to it the plug turns. */
function snap(h: handTypes.HandState, l: handTypes.Live, near: number): number {
  const { canSeat, target } = l.rig;
  h.snapped = canSeat && (near <= SNAP_PX || (Boolean(target) && h.over === target));
  if (h.snapped) {
    return 1;
  }
  return canSeat ? snapWeight(near) : 0;
}

/**
 * The player's hold: the plug on its spring toward the pointer, riding over what is under it (a part, the board, the desk), so it never sinks behind
 * the parts it passes or into the tray however slanted the view. Off the walls it goes on at its height over the deck.
 */
function playerHold(h: handTypes.HandState, l: handTypes.Live, { dt, cam }: handTypes.Step): void {
  const view = { cam, box: h.canvas.getBoundingClientRect() },
    goal = pointerGoal(h, l, view),
    dist = screenDistance(h, l, view);
  // (it keeps its choice of socket while it is snapped)
  if (!h.snapped && (l.rig.alts?.length ?? 0) > 0) {
    chooseSocket(l, dist);
  }
  const pre = preSeat(l),
    turn = hangingTurn(l, snap(h, l, dist(l.seat)));
  if (h.snapped) {
    goal.copy(pre);
  }
  // it goes only as far as its cable reaches (all of it at the socket, which its seated length reaches), at its height over the deck, and over
  // the parts in its way
  reach(l, goal, { turn, share: h.snapped ? 1 : REACH });
  if (!h.snapped) {
    clearParts(l, goal, turn);
  }
  spring(l, { goal, turn }, dt);
}

/** Where a scripted hold takes the plug `u` (0 to 1) of the way through, and how square to its socket. */
function scriptGoal(l: handTypes.Live, auto: handTypes.Auto, u: number): { goal: Vector3; w: number } {
  const { rig } = l,
    e = u * u * (3 - 2 * u),
    pre = preSeat(l);
  if (auto.dir === 'out') {
    return { goal: pre.clone().addScaledVector(V(l.seat.axis), rig.engage * AUTO_LIFT * e), w: 1 - e };
  }
  auto.from ??= V(l.pose.at);
  const lift = Math.sin(Math.PI * u) * rig.engage * 0.6;
  const goal = auto.from.clone().lerp(pre, e).addScaledVector(V(rig.deck.n), lift);
  return { goal, w: e };
}

/** The scripted lift or carry is over: the plug falls, or slides in. */
function endScript(h: handTypes.HandState, l: handTypes.Live, auto: handTypes.Auto): void {
  if (auto.dir === 'out') {
    if (auto.t >= AUTO_LIFT_S + 0.04) {
      fall(l);
    }
  } else if (auto.t >= AUTO_CARRY_S + 0.04) {
    h.snapped = true;
    startInsert(l, preSeat(l));
  }
}

/**
 * A scripted hold (no pointer): out, the plug rises straight out of its socket along its axis, hanging more and more by its cable, then falls;
 * in, it is carried over an arc from where it lies to the point in front of its socket, squares up, then slides in as a dropped plug does.
 * The spring, the reach of the cable and the clearance are the player's own, so the cable never stretches or goes through a part.
 */
function scriptHold(h: handTypes.HandState, held: { l: handTypes.Live; auto: handTypes.Auto }, dt: number): void {
  const { l, auto } = held;
  auto.t += dt * auto.speed;
  const out = auto.dir === 'out',
    u = Math.min(1, auto.t / (out ? AUTO_LIFT_S : AUTO_CARRY_S)),
    { goal, w } = scriptGoal(l, auto, u),
    turn = hangingTurn(l, w);
  reach(l, goal, { turn, share: !out && u >= 1 ? 1 : REACH });
  if (!out && u < 1) {
    clearParts(l, goal, turn);
  }
  spring(l, { goal, turn }, dt);
  endScript(h, l, auto);
}

export function hold(h: handTypes.HandState, l: handTypes.Live, step: handTypes.Step): void {
  if (h.auto) {
    scriptHold(h, { l, auto: h.auto }, step.dt);
  } else {
    playerHold(h, l, step);
  }
}
