// The plan of the studio's wall (studiowall3d.ts): what stands where. Pure: the cords and the camera read it; the wall is built from it.
import type { V3 } from '@/core/render/three/rope';
import { ispByTier } from '@/features/network/sim/specs';
import type { PortKind } from '../plugs3d';
import { ROUTER_BODY, ROUTER_SIZE, routerJack } from '../router3d';
import { pinwheel, TRIPLE } from '../swisssocket3d';
import type * as swisssocketTypes from '../swisssocket3d';

export { ROUTER_SIZE, routerTier } from '../router3d';

/** Units a mm. */
export const MM = 23;
/** The wall's face: its z (the case's back is at 2200, so a plug on the wall reaches out toward it). */
const WALL_Z = 700;
/** The mains plate (a Swiss triple socket, a 91 mm square frame) and how far it stands off the wall: 18 mm, a recess in it 13 deep. */
export const MAINS = { w: TRIPLE.frame * MM, h: TRIPLE.frame * MM, d: 18 * MM } as const;
/** The ISP's plate (80 x 80 mm) and its jack, a compact RJ45 jack at real size (or a QSFP+ cage, for the plan that copper cannot carry: `ispPort`). */
export const ISP = { w: 80 * MM, h: 80 * MM, d: 13 * MM } as const;
/** What copper carries (10GBASE-T), Mbit/s: a plan above it arrives on a QSFP+ cage, one at or under it on an RJ45 jack. */
const COPPER_MBPS = 10_000;
/** The kind of the ISP's plate port a plan arrives on, by its tier (`isp5`, the 20 Gbit/s backbone plan, is a QSFP+ cage); no plan: the plate's RJ45 jack. */
export const ispPort = (tier: number | null): PortKind =>
  (ispByTier(tier ?? 0)?.downMbps ?? 0) > COPPER_MBPS ? 'qsfp' : 'rj45';
/** How far west of the case's west face the plates start (the case, seen from the start view, hides the wall's points less than this far out when they are under the case's top). */
const PLATE_OFF = 7000;
/** The router's depth from the wall (every tier: its jacks stand in the same place): its body (`router3d.ts`) stands 160 off the wall. The size of each tier is `ROUTER_SIZE`, the model's. */
export const ROUTER_DEPTH = ROUTER_BODY + 160;
/** Which tiers the router can be. */
export const ROUTER_TIERS = [1, 2, 3, 4] as const;

/** The size of the router of a tier (an unknown tier: the first one's). */
export const routerSize = (tier: number): { w: number; h: number } =>
  ROUTER_SIZE[tier] ?? ROUTER_SIZE[1] ?? { w: 0, h: 0 };

/** A box of the world: x and y, y up. */
interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** What the wall is placed by: the case's west face (the rear I/O's), its top and width, and the floor under it. */
export interface WallIn {
  caseX: number;
  caseTop: number;
  caseW: number;
  floorY: number;
}

/** One socket of the mains plate: its recess's middle on the plate's face (a plug goes in along -z), and the turn of a plug in it (radians round z). */
interface WallSocket {
  at: V3;
  roll: number;
}

export interface WallPlan {
  /** The wall's face: its z and its extent. */
  face: Box & { z: number };
  /**
   * The mains plate: its box and face's z, its screw's point, its three sockets (the monitor's cord goes to the lower left one, the PC's to the lower right one, the
   * top one is free), and each cord's outlet (the socket's mouth) and plug turn, by cable id.
   */
  mains: Box & {
    z: number;
    screw: V3;
    sockets: [WallSocket, WallSocket, WallSocket];
    outlet: { pcmains: V3; monmains: V3 };
    turn: { pcmains: number; monmains: number };
  };
  /** The ISP's plate and its jack's face. */
  isp: Box & { z: number; jack: V3 };
  /** The router: its east end, the shelf's top, the front's z (its jacks' faces are 3 in) and the first LAN jack's and the WAN jack's faces. */
  router: { east: number; base: number; front: number; lan: V3; wan: V3; jacks: V3[] };
  /** What the default view takes in besides the case (a box of the world). */
  frame: Box;
  /** The power lens's plate for the mains: the plate's middle and half-extents (the world). */
  plate: { x: number; y: number; hx: number; hy: number };
  /** Moves with the plan: the stage builds the wall again. */
  key: string;
}

/** The ISP's plate with its west edge at `x0` and its foot at `y0`. */
function ispPlan(x0: number, y0: number): WallPlan['isp'] {
  const z = WALL_Z + ISP.d;
  return { x0, x1: x0 + ISP.w, y0, y1: y0 + ISP.h, z, jack: [x0 + ISP.w / 2, y0 + ISP.h * 0.6, z - 3] };
}

/** The mains plate round the middle (`mx`, `my`): the screw of its pinwheel at the plate's middle. */
function mainsPlan(mx: number, my: number): WallPlan['mains'] {
  const fz = WALL_Z + MAINS.d,
    y0 = my - MAINS.h / 2;
  const socket = (s: swisssocketTypes.PinSocket): WallSocket => ({
    at: [mx + s.x * MM, my + s.y * MM, fz],
    roll: s.roll,
  });
  const [top, left, right] = pinwheel();
  const sockets: WallPlan['mains']['sockets'] = [socket(top), socket(left), socket(right)];
  return {
    x0: mx - MAINS.w / 2,
    x1: mx + MAINS.w / 2,
    y0,
    y1: y0 + MAINS.h,
    z: fz,
    screw: [mx, my, fz],
    sockets,
    outlet: { pcmains: sockets[2].at, monmains: sockets[1].at },
    turn: { pcmains: sockets[2].roll, monmains: sockets[1].roll },
  };
}

/** The router on its shelf: its east end and the shelf's top. */
function routerPlan(east: number, base: number): WallPlan['router'] {
  const front = WALL_Z + ROUTER_DEPTH;
  const face = (k: number): V3 => {
    const j = routerJack(k);
    return [east + j[0], base + j[1], front + j[2]];
  };
  const lan = face(0),
    wan = face(4);
  return { east, base, front, lan, wan, jacks: [lan, face(1), face(2), face(3), wan] };
}

/** The plan: the ISP's plate over the mains plate on the case's west side, above where the case hides the wall from the stage's camera, the router on its shelf by the plates. */
export function wallPlan(i: WallIn): WallPlan {
  const x0 = i.caseX - PLATE_OFF,
    row = i.caseTop - 1550;
  const isp = ispPlan(x0, row);
  // (the mains plate under the ISP's, on the same column)
  const mx = x0 + ISP.w / 2,
    my = row - 160 - MAINS.h + MAINS.h / 2;
  const mains = mainsPlan(mx, my);
  const router = routerPlan(i.caseX - 300, row + 200);
  const face = { x0: i.caseX - 14_000, x1: i.caseX + i.caseW + 9000, y0: i.floorY, y1: i.floorY + 24_000, z: WALL_Z };
  const frame = { x0: x0 - 200, x1: router.east + 200, y0: mains.y0, y1: isp.y1 };
  return {
    face,
    mains,
    isp,
    router,
    frame,
    plate: { x: mx, y: my, hx: MAINS.w / 2, hy: MAINS.h / 2 },
    key: [i.caseX, i.caseTop, i.caseW, i.floorY].map((v) => Math.round(v)).join('|'),
  };
}

/** What a machine on the stage needs of the wall: its plan, and where the stage's monitor lets its power cord out (the world), or null with no monitor. */
export interface StageWall {
  plan: WallPlan;
  monitor: { at: V3; axis: V3 } | null;
}

/** How far behind a jack's face a plug's mouth sits (the plug's body is in the jack's mouth). */
export const JACK_SINK = 20;

/** The router's solid, for a cord to keep off: its box at a tier, shelf included. */
export function routerSolid(p: WallPlan, tier: number | null): { min: V3; max: V3 } {
  const s = routerSize(tier ?? 1);
  return {
    min: [p.router.east - s.w - 200, p.router.base - 160, p.face.z],
    max: [p.router.east + 200, p.router.base + s.h, p.router.front - 6],
  };
}

/** What the wall shows of the game's network: the tiers fitted. The jacks' lights are not here: the link's frames drive them (`lights`). */
export interface WallNet {
  /** The router's and the plan's tiers; null: none fitted. */
  router: number | null;
  isp: number | null;
}

/** The plan's tier of a game's plan id (`isp3` is 3), or null. */
export const ispTier = (id: string | null | undefined): number | null => {
  const k = /^isp(?<tier>\d+)$/u.exec(id ?? '');
  return k ? Number(k[1]) : null;
};
