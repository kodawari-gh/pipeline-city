// A draggable cable's rig (docs/render/three.md): what Machine3D knows of a lead to build it seated or loose, and what the hand
// (plughand3d.ts) needs to hold it live. Each strand leaves a fixed point (its grommet, its device); the plug model is built in its socket, so
// any other place of the plug is a pose from there: a pivot at the socket's mouth, moved and turned. One model and one comb of strands serve
// the seated cable, the loose one and the held one, so nothing swaps when a plug goes in or out. Each strand has one length, the one it has
// seated: loose or held, the plug goes only as far as that reaches.
import { Group, Quaternion, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { mergeWithin } from '@/core/render/three/merge';
import { must } from '@/core/render/must';
import { hang, lengthOf } from '@/core/render/three/rope';
import type * as ropeTypes from '@/core/render/three/rope';
import { T, V, exitAt, middle, poseOnTip } from './cablegeom3d';
import type * as cablegeom3dTypes from './cablegeom3d';
import { freedom, looseAt, spineEnv, spineLength } from './cablereach3d';
import type { RigPower } from './power/runs';
import { cableMesh } from './wires3d';
import type * as wires3dTypes from './wires3d';

export { along, exitAt, middle, prefixOf, resample, withinReach } from './cablegeom3d';
export type { Pose, Seat } from './cablegeom3d';
export { freedom, looseAt, spineEnv, spineLength, withinCable } from './cablereach3d';
export { reelAt } from './cablereel3d';

/** A loose plug that came to rest where it was dropped, and its strands as they lay (the hand keeps them: nothing hangs again). */
export interface Rest {
  pose: cablegeom3dTypes.Pose;
  strands?: ropeTypes.V3[][];
}

export interface CableRig {
  /** The cable's kind (`atx`, `cpu`, `pcie1`, `cpufan`, `video`, ...). */
  id: string;
  /** What the player plugs it into, for the label ("the 24-pin"). */
  name: string;
  /** The scene id of what takes it (outlined while it is held), or null. */
  target: string | null;
  look: wires3dTypes.Look;
  /** A look for each strand where they differ (the case's switch and LED wires): the built cable wears them, the hand's live sleeve has only `look`. */
  looks?: readonly wires3dTypes.Look[];
  /** The case's own lead (`panelRigs`), not the game's: no cable of the sim, no run of the power lens, nothing to pick. The stage plugs and pulls it for the show. */
  inert?: boolean;
  env: wires3dTypes.Env;
  /** Where each strand leaves its grommet or its device (into the cable). */
  fixed: ropeTypes.RopeEnd[];
  /** The plug's model built in its socket, and where each strand leaves it there. */
  model: () => { root: threeTypes.Object3D; strands: ropeTypes.RopeEnd[] };
  seat: cablegeom3dTypes.Seat;
  /** Other sockets of the same kind on the seat's axis (a graphics card's display port, as well as the board's): the held plug lines up with the
   *  one nearest the pointer, and `connectCable` names it. `port` is `connectCable`'s port argument; `seat.port` is the seat's own. `model`:
   *  the plug that socket takes (one of another size or turn: a card's real HDMI, the board's smaller one), built in the rig's seat. */
  alts?: {
    port: string;
    at: ropeTypes.V3;
    model?: () => { root: threeTypes.Object3D; strands: ropeTypes.RopeEnd[] };
  }[];
  /** `connectCable`'s port argument for the seat itself. */
  port?: string | undefined;
  /** False when nothing takes it now (a PCIe lead with no card): its seat is only where its model is built. */
  canSeat: boolean;
  /** How far the plug goes in: it pops free past this, it lines up this far out of the mouth. */
  engage: number;
  /** The seated strands (each from its fixed point to its exit), as the static build hangs them: their lengths are the cable's. */
  seated: (exits: ropeTypes.RopeEnd[]) => ropeTypes.V3[][];
  /** What a held plug moves over and never goes behind (its inside faces the view): the board's face in the case, not down among the
   *  grommets on the tray; the desk in the room. A cable that pulls the plug in keeps it at its height over this. */
  deck: ropeTypes.Plane;
  /** The live ropes' points and stiffness, and the straight lead out of each end. */
  n: number;
  stiff: number;
  lead: number;
  /** What shows only while it is seated (a wall socket, a second run). */
  extra?: () => threeTypes.Object3D;
  /** What the power lens follows of it besides its strands: which way the power runs, and what the cable does past its fixed end (docs/render/power.md). */
  power?: RigPower;
}

/**
 * A plug model (plugs3d.ts: built round its own z axis, its socket's mouth at z = -l, the cable leaving at 0) standing in its seat, turned `roll`
 * round the seat's axis (a socket's keyed side down or toward the board): its model and its exit.
 */
export function seatPlug(
  seat: cablegeom3dTypes.Seat,
  plug: { body: threeTypes.Object3D; l: number },
  roll = 0,
): { root: threeTypes.Object3D; strands: ropeTypes.RopeEnd[] } {
  const root = new Group(),
    ax = V(seat.axis),
    { body, l } = plug;
  body.rotation.z = roll;
  root.add(body);
  root.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), ax);
  root.position.copy(V(seat.at).addScaledVector(ax, l));
  return { root, strands: [{ at: T(V(seat.at).addScaledVector(ax, l + 2)), dir: seat.axis }] };
}

/** The plug model under a pivot at its seat, placed at a pose. */
export function pivotOf(seat: cablegeom3dTypes.Seat, root: threeTypes.Object3D, pose?: cablegeom3dTypes.Pose): Group {
  const pivot = new Group(),
    inner = new Group();
  inner.position.set(-seat.at[0], -seat.at[1], -seat.at[2]);
  inner.add(root);
  pivot.add(inner);
  setPose(pivot, pose ?? { at: seat.at, q: new Quaternion() });
  return pivot;
}

export function setPose(pivot: threeTypes.Object3D, pose: cablegeom3dTypes.Pose): void {
  pivot.position.set(pose.at[0], pose.at[1], pose.at[2]);
  pivot.quaternion.copy(pose.q);
}

/** Each strand's length: the one it has seated, from its fixed point to its exit. */
export const lengthsOf = (rig: CableRig, exits: readonly ropeTypes.RopeEnd[]): number[] =>
  rig.seated([...exits]).map((s) => lengthOf(s));

/** A loose cable: at its rest pose, or hanging from its strands' middle with the plug at the tip. Each strand runs to its exit at its length. */
export function looseState(
  rig: CableRig,
  exits: readonly ropeTypes.RopeEnd[],
  rest: Rest | undefined,
): { rest: Rest; strands: ropeTypes.V3[][] } {
  const opt = { r: rig.look.r, stiff: rig.stiff, n: rig.n, lead: rig.lead, ...rig.env },
    lengths = lengthsOf(rig, exits);
  let r = rest;
  if (!r) {
    const spine = hang({
        a: middle(rig.fixed),
        b: null,
        length: spineLength(rig, exits, lengths),
        ...opt,
        ...spineEnv(rig),
      }),
      tip = must(spine.at(-1), 'spine tip'),
      prev = must(spine.at(-2), 'spine point');
    const way = V(tip).sub(V(prev)).normalize(),
      pose = poseOnTip(rig.seat, exits, { at: tip, dir: T(way), free: freedom(rig, exits, lengths) });
    r = { pose: { at: looseAt(rig, exits, { lengths, pose }), q: pose.q } };
  }
  const strands =
    r.strands ??
    rig.fixed.map((a, i) =>
      hang({ a, b: exitAt(must(exits[i], 'cable exit'), rig.seat, r.pose), length: lengths[i] ?? 0, ...opt }),
    );
  return { rest: r, strands };
}

/** The plug's still parts in a few draws (the plug's group and the strands' mesh keep their places, ids and flags). */
function merged(g: Group): Group {
  mergeWithin(g);
  return g;
}

/**
 * The rig's cable as it stands (Machine3D adds it to the cable's tagged group; the hand hides it while it holds the cable): the plug in its
 * socket with the seated strands, or loose at its rest pose.
 */
export function rigStatic(rig: CableRig, seated: boolean, rest: Rest | undefined): Group {
  return rigBuild(rig, seated, rest).group;
}

/** `rigStatic`, with the points the strands settled to (from each fixed end to the plug) and whether the plug is in: the power lens follows them. */
export function rigBuild(
  rig: CableRig,
  seated: boolean,
  rest: Rest | undefined,
): { group: Group; strands: ropeTypes.V3[][]; seated: boolean } {
  const g = new Group(),
    m = rig.model();
  g.userData['rig'] = true;
  if (seated && rig.canSeat) {
    m.root.userData['plug'] = true;
    const strands = rig.seated(m.strands);
    g.add(m.root, ...skins(rig, strands));
    if (rig.extra) {
      g.add(rig.extra());
    }
    return { group: merged(g), strands, seated: true };
  }
  const l = looseState(rig, m.strands, rest);
  const pivot = pivotOf(rig.seat, m.root, l.rest.pose);
  pivot.userData['plug'] = true;
  g.add(pivot, ...skins(rig, l.strands));
  return { group: merged(g), strands: l.strands, seated: false };
}

/** The meshes of a rig's strands: one for all of them, or one for each where the strands have looks of their own (`CableRig.looks`). */
function skins(rig: CableRig, strands: readonly ropeTypes.V3[][]): threeTypes.Object3D[] {
  const { looks } = rig;
  return looks ? strands.map((s, i) => cableMesh(s, looks[i] ?? rig.look)) : [cableMesh(strands, rig.look)];
}
