// A card's PCIe edge: the gold finger tab that stands down in the slot (cardpcb3d.ts).
import { BoxGeometry } from 'three';
import type * as threeTypes from 'three';
import { instanced, rectBox } from '@/core/render/three/geometry';
import * as spec from './cardspec3d';
import { gold } from './pcbshape3d';
import { FINGER, KEY, TAB } from './pcie';

/** The tab: where it starts along the card, how wide it is, the slot's line and the depth of the PCB's face. */
interface TabAt {
  x: number;
  w: number;
  y0: number;
  Z: number;
}

/**
 * A card's PCIe edge, lying (north of the slot's line; standing, down in the slot): the tab from `x` for `w`, split by its key's notch, a gold
 * finger per pin on both faces at the real 1 mm pitch (`pcie.ts`). (The tab's face and its gold sit just under the art's plane: lying flat, the
 * 2D face covers them.)
 */
export function pcieTab(g: threeTypes.Group, at: TabAt, pcbM: threeTypes.MeshStandardMaterial): void {
  const { x, w, y0, Z } = at,
    { MM, PCB_T } = spec;
  const runs: readonly (readonly [number, number])[] =
    w > KEY.at + KEY.w + 4 * MM
      ? [
          [x, KEY.at],
          [x + KEY.at + KEY.w, w - KEY.at - KEY.w],
        ]
      : [[x, w]];
  const pins: { x: number; y: number; z: number; sx: number; sy: number; sz: number }[] = [],
    fl = FINGER.len,
    fy = y0 - TAB + FINGER.from + fl / 2;
  for (const [a, l] of runs) {
    g.add(rectBox({ x: a, y: y0 - TAB, w: l, h: TAB }, Z - PCB_T, Z - 1, pcbM));
    for (let p = a + 0.5 * MM; p < a + l - 0.3 * MM; p += MM) {
      for (const z of [Z - 0.7, Z - PCB_T - 0.3]) {
        pins.push({ x: p, y: -fy, z, sx: FINGER.w, sy: fl, sz: 0.6 });
      }
    }
  }
  g.add(instanced(new BoxGeometry(1, 1, 1), gold(), pins));
}
