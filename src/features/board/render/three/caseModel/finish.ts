// What closes a case (case3d.ts): the top's dust filter, the thumbscrews, the click plate and the door the side panel hangs in.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { rectBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { seeThrough, tag, unseen } from '@/core/render/three/pick';
import { CASE_Z } from '@/features/room/render/three/roomplan';
import { CASE } from '../../layout/layout';
import { decalTop, FRONT, perfMat, thumbscrews } from '../casekit3d';
import type * as bodyTypes from './body';
import type * as ctxTypes from './ctx';
import { OEM_BEZEL } from './looks';

/** The top's dust filter over the opening above the top fans: fine nylon on the plain cases (it must not catch the room's warm light), a hex mesh on the showcase. */
export function topFilter({ root, kind, body }: ctxTypes.CaseCtx, vent: bodyTypes.Vent): void {
  const { x0, x1, z0, z1 } = vent,
    w = x1 - x0,
    h = z1 - z0;
  const mesh =
    kind === 'show'
      ? perfMat('hex', w, h, 70, 0x2a_2d_32, { metal: 0.5, rough: 0.45 })
      : perfMat('mesh', w, h, 40, 0x15_17_1b, { metal: 0.02, rough: 0.95 });
  root.add(decalTop(CASE.y - 3, x0, x1, z0, z1, mesh));
  for (const z of [z0 - 30, z1 + 30]) {
    root.add(rectBox({ x: x0 - 60, y: CASE.y - 10, w: w + 120, h: 14 }, z - 30, z + 30, body));
  }
  for (const x of [x0 - 30, x1 + 30]) {
    root.add(rectBox({ x: x - 30, y: CASE.y - 10, w: 60, h: 14 }, z0, z1, body));
  }
}

const FLANGE_D = 260;
const bareKnurl = () => mat(0x4e_53_60, { metalness: 0.6, roughness: 0.35 });

/**
 * The thumbscrews. The Mini's two hold its panel's rear flange, folded round onto the rear wall (each a group at the screw's axis:
 * machine3d.ts turns them out before the panel opens). The back panel's flange has two on every case (black on the dark ones).
 */
export function panelScrews({ root, side, kind, body, bottom }: ctxTypes.CaseCtx): threeTypes.Object3D[] {
  const C = CASE,
    screws: threeTypes.Object3D[] = [],
    flange = { x: C.x - 12, y: C.y + 160, w: 12, h: bottom - C.y - 320 },
    ys = [C.y + 700, bottom - 700];
  if (kind === 'oem') {
    const knurl = bareKnurl();
    side.add(rectBox(flange, FRONT - FLANGE_D, FRONT, body));
    for (const y of ys) {
      const s = thumbscrews([{ x: 12, y: 0, z: 0 }], 'x-', 100, 96, knurl);
      s.position.set(C.x - 24, -y, FRONT - FLANGE_D / 2);
      screws.push(s);
      side.add(s);
    }
  }
  const knurl = kind === 'oem' ? bareKnurl() : mat(0x1d_1e_22, { metalness: 0.55, roughness: 0.4 });
  root.add(rectBox(flange, CASE_Z, CASE_Z + FLANGE_D, body));
  const spots = ys.map((y) => ({ x: C.x - 12, y: -y, z: CASE_Z + FLANGE_D / 2 }));
  root.add(thumbscrews(spots, 'x-', 100, 96, knurl));
  return screws;
}

/**
 * The side panel in its door: a click on the shut side opens the case (an unseen plate over it; machine3d.ts lets rays at it only while the
 * panel is shut), and the panel hangs from its front edge (the Mini's from the edge of its sheet, under the plastic front).
 */
export function hangDoor({ side, kind, ex }: ctxTypes.CaseCtx): { door: Group; hit: threeTypes.Mesh; px: number } {
  side.traverse(seeThrough);
  const plate = rectBox(
    kind === 'oem' ? { ...CASE, w: CASE.w - OEM_BEZEL } : CASE,
    FRONT,
    FRONT + 4,
    mat(0, { transparent: true, opacity: 0, depthWrite: false }),
  );
  const hit = tag(plate, 'case.side');
  side.add(unseen(hit));
  const px = kind === 'oem' ? ex - OEM_BEZEL : ex,
    door = new Group();
  door.position.set(px, 0, FRONT);
  side.position.set(-px, 0, -FRONT);
  door.add(side);
  return { door, hit, px };
}
