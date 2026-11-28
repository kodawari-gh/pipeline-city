// The Mini's controls (controls.ts): a square button and two lamps on top of its plastic front, the ports and a reset button on its face.
import type * as threeTypes from 'three';
import { rectBox, softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { seeThrough } from '@/core/render/three/pick';
import { CASE } from '../../layout/layout';
import { FRONT } from '../casekit3d';
import { black, boxW, drumX, steel } from './common';
import type * as commonTypes from './common';
import { hitPlate } from './controlPanel';
import type * as controlPanelTypes from './controlPanel';

/** The button and the lamps on top. */
function onTop({ root, power, leds }: controlPanelTypes.Controls, ex: number): void {
  const zb = FRONT - 650,
    bx = ex - 60,
    ty = CASE.y - 8,
    beige = mat(0x4e_53_60, { roughness: 0.55 });
  const groove = mat(0x13_15_18, { roughness: 0.8 });
  power.add(
    softBox({ x: bx - 95, y: ty - 34, w: 190, h: 34 }, zb - 95, zb + 95, beige, 14),
    rectBox({ x: bx - 60, y: ty - 36, w: 120, h: 3 }, zb - 6, zb + 6, groove),
  );
  power.add(hitPlate(bx, ty, zb));
  const lamp = (m: threeTypes.Material, z0: number, z1: number) =>
    seeThrough(rectBox({ x: bx - 30, y: ty - 10, w: 60, h: 10 }, z0, z1, m));
  root.add(power, lamp(leds.on, zb - 300, zb - 220), lamp(leds.disk, zb - 420, zb - 340));
  const errLamp = rectBox({ x: bx - 20, y: ty - 8, w: 40, h: 8 }, zb - 520, zb - 470, leds.err);
  root.add(seeThrough(errLamp));
}

/** The face: a reset button, two USB ports and the audio jacks under the bay covers. */
function onFace(root: threeTypes.Group, f: commonTypes.Frame, ex: number): void {
  const face = ex + 50,
    y0 = CASE.y + 1650,
    zc = (f.z0 + f.z1) / 2;
  const reset = mat(0x4e_53_60, { roughness: 0.6 });
  root.add(boxW({ x: [face, face + 14], y: [-(y0 + 40), -(y0 - 40)], z: [zc + 500, zc + 580] }, reset));
  for (const dz of [-330, -170]) {
    const z = zc + dz;
    root.add(
      boxW({ x: [face, face + 8], y: [-(y0 + 56), -(y0 - 56)], z: [z - 28, z + 28] }, steel()),
      boxW({ x: [face + 6, face + 10], y: [-(y0 + 46), -(y0 - 46)], z: [z - 20, z + 20] }, black()),
    );
  }
  // (the jacks' rings are satin metal, not the old pink and green: a base colour is never saturated, art-style C1)
  for (const dz of [40, 160]) {
    const ring = mat(0x95_9a_a3, { metalness: 0.7, roughness: 0.38 });
    root.add(
      drumX({ x: face + 6, y: -y0, z: zc + dz }, { r: 30, len: 10 }, ring),
      drumX({ x: face + 10, y: -y0, z: zc + dz }, { r: 17, len: 6 }, black()),
    );
  }
}

export function miniControls(c: controlPanelTypes.Controls, f: commonTypes.Frame, ex: number): void {
  onTop(c, ex);
  onFace(c.root, f, ex);
}
