// The keyboard on the desk's mat (`props3d.ts`): its case and cable; the keys in `propKeyCaps.ts`.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { SEG, rectBox, softBox, tube } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { KEYS_D, KEYS_W, addKeys } from './propKeyCaps';
import { MM } from './propUnits';

/** Where the keyboard's cable ends on the desk (x, z from the keyboard's middle): the grommet that takes it down through the top (`room3d/tabletop.ts`). */
export const KEY_LEAD = [-2650, -6100] as const;

/** The case's rim round the keys. */
const RIM = 180;

/** An aluminium case with a raised rim round a dark plate. */
function keyCase(board: Group): void {
  const W = KEYS_W,
    D = KEYS_D,
    rim = RIM;
  const caseM: threeTypes.Material = mat(0x2a_2d_32, { roughness: 0.4, metalness: 0.3 });
  board.add(softBox({ x: -W / 2 - rim, y: -200, w: W + 2 * rim, h: 200 }, -D / 2 - rim, D / 2 + rim, caseM, 70));
  for (const r of [
    { x: -W / 2 - rim, w: rim + 20 },
    { x: W / 2 - 20, w: rim + 20 },
  ] as const) {
    board.add(softBox({ x: r.x, y: -300, w: r.w, h: 300 }, -D / 2 - rim, D / 2 + rim, caseM, 50));
  }
  for (const [z0, z1] of [
    [-D / 2 - rim, -D / 2 + 20],
    [D / 2 - 20, D / 2 + rim],
  ] as const) {
    board.add(softBox({ x: -W / 2 - rim, y: -300, w: W + 2 * rim, h: 300 }, z0, z1, caseM, 50));
  }
  board.add(rectBox({ x: -W / 2, y: -210, w: W, h: 10 }, -D / 2, D / 2, mat(0x13_15_18, { roughness: 0.7 })));
}

/** The cable: out of the back, over the mat's edge, back to the wall west of the monitor's foot. */
function cable(): threeTypes.Object3D {
  return tube(
    [
      [-1800, 160, -KEYS_D / 2 - RIM],
      [-1950, 35, -KEYS_D / 2 - 520],
      [-2450, 30, -1990],
      [-2560, -15, -2300],
      [-2620, -15, -3600],
      [KEY_LEAD[0], -15, KEY_LEAD[1]],
    ],
    { r: 45, sides: SEG.cord },
    mat(0x2a_2d_32, { roughness: 0.6 }),
  );
}

/**
 * A 75% mechanical keyboard on the mat: an aluminium case with a raised rim round a dark plate, tapered caps (letters, darker modifiers, terracotta
 * Esc and Enter) with their legends, the board tilted up at the back, its cable off the back to the grommet near the wall (`KEY_LEAD`).
 */
export function keyboard(cx: number, deskY: number, z: number): Group {
  const g = new Group(),
    board = new Group();
  // (its baked occlusion: the gaps between the caps, the plate inside the rim; `vertexao.ts`)
  g.userData['ao'] = 25 * MM;
  keyCase(board);
  addKeys(board);
  // tilted up at the back on its feet
  board.rotation.x = 0.05;
  board.position.y = 70;
  g.add(board);
  g.add(cable());
  g.position.set(cx, -deskY + 40, z);
  return g;
}
