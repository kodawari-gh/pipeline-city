// The fan sink's housing (sink3d.ts): its floor on the casting's rails, a wall down each side (north and south), the fins between them along the
// rails' channels, the cover with its round grille.
import { BoxGeometry, Mesh, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { SEG, drum, place, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { outlinePts, shapeOf, slab } from './casekit3d';

/**
 * The fan sink's housing: its underside (clear of the memory sockets' latches, 301 over the board), the floor its fins stand on, the fan's
 * underside, the cover's underside and its top (under the tower cooler's fans, at BOARD_Z + 780).
 */
export const HEAD = {
  base: BOARD_Z + 330,
  floor: BOARD_Z + 370,
  fan: BOARD_Z + 488,
  cover: BOARD_Z + 722,
  top: BOARD_Z + 742,
} as const;
/** The housing's two side walls, its fins' pitch and thickness. */
const WALL = 18,
  HEAD_PITCH = 46,
  HEAD_FIN = 12;

/** The housing to build: its footprint `box`, the fan's square `spot` and the casting's material. */
export interface SinkHead {
  box: geometryTypes.RectLike;
  spot: geometryTypes.RectLike;
  anod: threeTypes.MeshStandardMaterial;
}

// (the casting's material is a skin's, so the palette merge leaves it: its meshes merge by that material into one draw. Plain meshes merge, an
// instanced one does not: the fins and the spokes are `copies`)
function copies(
  geo: BoxGeometry,
  m: threeTypes.MeshStandardMaterial,
  at: readonly { x: number; y: number; z: number; rz?: number }[],
): Mesh[] {
  return at.map((p) => {
    const o = place(new Mesh(geo, m));
    o.position.set(p.x, p.y, p.z);
    o.rotation.z = p.rz ?? 0;
    return o;
  });
}

/** A circle round the fan's middle, in the housing's shape space. */
const circle = (c: { x: number; y: number }, rad: number, n = 64): Vector2[] =>
  Array.from(
    { length: n },
    (_, k) => new Vector2(c.x + Math.cos((k / n) * Math.PI * 2) * rad, -c.y + Math.sin((k / n) * Math.PI * 2) * rad),
  );

/** The floor, the two side walls and the fins between them. */
function body(g: threeTypes.Group, h: SinkHead): void {
  const { box: H, anod } = h;
  const floor = shapeOf(outlinePts(H, 60));
  g.add(slab(floor, HEAD.base, HEAD.floor, anod, 6));
  for (const y of [H.y, H.y + H.h - WALL]) {
    g.add(softBox({ x: H.x, y, w: H.w, h: WALL }, HEAD.floor - 4, HEAD.cover + 2, anod, 6));
  }
  const n = Math.floor((H.h - 2 * WALL - HEAD_FIN) / HEAD_PITCH),
    y0 = H.y + (H.h - (n - 1) * HEAD_PITCH) / 2,
    fh = HEAD.fan - 8 - HEAD.floor;
  const fin = new BoxGeometry(H.w - 16, HEAD_FIN, fh),
    at = Array.from({ length: n }, (_, k) => ({ x: H.x + H.w / 2, y: -(y0 + k * HEAD_PITCH), z: HEAD.floor + fh / 2 }));
  g.add(...copies(fin, anod, at));
}

/** The cover and the grille in its opening: four spokes from its rim to a round badge, a ring halfway (flush under the cover's face). */
function cover(g: threeTypes.Group, h: SinkHead): void {
  const { box: H, spot, anod } = h,
    c = { x: spot.x + spot.w / 2, y: spot.y + spot.h / 2 },
    R = spot.w * 0.46;
  const plate = shapeOf(outlinePts(H, 60), [circle(c, R)]);
  g.add(slab(plate, HEAD.cover, HEAD.top, anod, 6));
  const zg = HEAD.top - 10,
    spoke = R * 0.72,
    at = R * 0.28 + spoke / 2;
  const spokes = [1, 3, 5, 7].map((k) => ({
    x: c.x + Math.cos((k * Math.PI) / 4) * at,
    y: -c.y + Math.sin((k * Math.PI) / 4) * at,
    z: zg,
    rz: (k * Math.PI) / 4,
  }));
  g.add(...copies(new BoxGeometry(spoke, 22, 16), anod, spokes));
  const ring = shapeOf(circle(c, R * 0.64 + 9), [circle(c, R * 0.64 - 9)]);
  g.add(slab(ring, zg - 8, zg + 8, anod));
  const boss = mat(0x95_9a_a3, { metalness: 0.8, roughness: 0.3 });
  g.add(
    drum({ ...c, z0: zg - 12, z1: HEAD.top + 4, r: R * 0.3, sides: SEG.ring }, anod),
    drum({ ...c, z0: HEAD.top + 4, z1: HEAD.top + 7, r: R * 0.2, sides: SEG.ring }, boss),
  );
}

/** The housing of the same casting over the fan's square. */
export function sinkHead(g: threeTypes.Group, h: SinkHead): void {
  body(g, h);
  cover(g, h);
}
