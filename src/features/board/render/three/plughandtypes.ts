// The state of the hand that holds a cable's plug (plughand3d.ts), and what it reads of its host.
import type * as threeTypes from 'three';
import type * as ropeTypes from '@/core/render/three/rope';
import type { Sleeve } from '@/core/render/three/sleeve';
import type * as cablerig3dTypes from './cablerig3d';
import type { Machine3D } from './machine3d';

export type Phase = 'pull' | 'reseat' | 'held' | 'insert' | 'wait' | 'eject' | 'fall' | 'blend';

/** A frame's length and its camera. */
export interface Step {
  dt: number;
  cam: threeTypes.PerspectiveCamera;
}

/** A cable the hand draws itself: its plug in a pivot, its strands in a sleeve. */
export interface Drawn {
  rig: cablerig3dTypes.CableRig;
  /** Where the model's strands leave it, in its socket. */
  exits: ropeTypes.RopeEnd[];
  pivot: threeTypes.Group;
  sleeve: Sleeve;
  mesh: threeTypes.Mesh;
}

/** The cable held. */
export interface Live extends Drawn {
  ropes: ropeTypes.Rope[];
  /** Each strand's length (its seated one: it never changes), and how far the plug may turn from its seated turn (`freedom`). */
  lengths: number[];
  free: number;
  /** What the plug rides over and its spine falls in: the rig's walls and parts, and its deck (`spineEnv`). */
  space: { planes: ropeTypes.Plane[]; solids: ropeTypes.Solid[] };
  pose: cablerig3dTypes.Pose;
  vel: threeTypes.Vector3;
  phase: Phase;
  t: number;
  /** A slide's start (its engage's share), and what is left of the spring's way when the slide in began. */
  from: number;
  off: threeTypes.Vector3;
  /** The socket the plug lines up with now (the rig's own, or one of its `alts`), and its `connectCable` port. */
  seat: cablerig3dTypes.Seat;
  port: string | undefined;
  /** The plug's model in the pivot, and what built it (a socket of another size takes a plug of its own). */
  plug: threeTypes.Object3D;
  build: cablerig3dTypes.CableRig['model'];
  spine?: ropeTypes.Rope;
  blend?: { a: ropeTypes.V3[][]; b: ropeTypes.V3[][] };
}

/** What the hand reads of the game: which cables are plugged in (a game's cable, or a lead the stage adds: Build my PC's front-panel leads). */
export interface HandSnap {
  cables: readonly { id: string; connected: boolean }[];
}

export interface HandHost {
  machine: () => Machine3D | null;
  snapshot: () => HandSnap | null;
  toast: (text: string, cx: number, cy: number) => void;
  /** Where a plug in or out goes (the game's store by default; Build my PC has its own game and passes its own). */
  connect?: (id: string, port?: string) => void;
  disconnect?: (id: string) => void;
}

/** A scripted step (Build my PC): the hand pulls a plug out and lets it fall, or carries a loose plug to its socket and pushes it in, with no pointer. */
export interface Auto {
  dir: 'out' | 'in';
  /** The plug's place when the carry began (set at the first held frame). */
  from?: threeTypes.Vector3;
  t: number;
  speed: number;
  done: (ok: boolean) => void;
}

/**
 * A cable run out of its hole or taken back into it (Build my PC, `cablerig3d.ts` "the reel"). `in`: run out to its socket, pushed in; `loose`: run out to
 * where it lies; `out`: taken back from where it lies, and gone (its part is leaving).
 */
export interface Reel extends Drawn {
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

export interface HandState {
  readonly root: threeTypes.Group;
  readonly host: HandHost;
  readonly canvas: HTMLCanvasElement;
  readonly ray: threeTypes.Raycaster;
  readonly plane: threeTypes.Plane;
  live: Live | null;
  auto: Auto | null;
  reel: Reel | null;
  /** The pointer, where it pressed, and the scene id under it (the backdrops too). */
  px: number;
  py: number;
  sx: number;
  sy: number;
  over: string | null;
  snapped: boolean;
  /** The built cable hidden while the hand holds it. */
  hidden: threeTypes.Object3D | null;
}
