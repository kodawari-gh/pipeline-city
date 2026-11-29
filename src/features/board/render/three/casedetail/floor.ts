// The floor's opening under the power supply's fan, and the filter over it (casedetail3d.ts).
import { Group, Mesh, PlaneGeometry } from 'three';
import { rectBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { CASE } from '../../layout/layout';
import { basementPlan, psuFan } from '../basement3d';
import { perfMat } from '../casekit3d';
import { kindTone } from './common';
import type * as commonTypes from './common';

/** The opening in the floor under the power supply's fan (layout x and depth). */
export function psuIntake(): { x0: number; x1: number; z0: number; z1: number } {
  const { x, z: zc, r } = psuFan(basementPlan().psu);
  return { x0: x - r - 40, x1: x + r + 40, z0: zc - r - 40, z1: zc + r + 40 };
}

/**
 * Over the floor's opening under the power supply: the Mini's punched plate, the others' slide-out dust filter, a fine mesh in a frame that runs in
 * the floor's thickness back to the rear wall, where its tab shows under the mains inlet.
 */
export function psuFilter(f: commonTypes.Frame, bottom: number): Group {
  const g = new Group(),
    o = psuIntake(),
    y = bottom - 40,
    w = o.x1 - o.x0,
    d = o.z1 - o.z0;
  const plate = new PlaneGeometry(w, d);
  const sheet = new Mesh(
    plate,
    f.kind === 'oem'
      ? perfMat('round', w, d, 56, kindTone(f.kind), { metal: 0.05, rough: 0.6 })
      : perfMat('mesh', w, d, 34, 0x15_17_1b, { metal: 0.02, rough: 0.95 }),
  );
  sheet.rotation.x = Math.PI / 2;
  sheet.position.set((o.x0 + o.x1) / 2, -y, (o.z0 + o.z1) / 2);
  g.add(sheet);
  if (f.kind === 'oem') {
    return g;
  }
  // its frame round the sheet, and the tab at the rear wall
  const frame = mat(0x13_15_18, { roughness: 0.6 }),
    e = 30;
  for (const [x0, x1, z0, z1] of [
    [o.x0, o.x1, o.z0, o.z0 + e],
    [o.x0, o.x1, o.z1 - e, o.z1],
    [o.x0, o.x0 + e, o.z0, o.z1],
    [o.x1 - e, o.x1, o.z0, o.z1],
  ] as const) {
    g.add(rectBox({ x: x0, y: y - 10, w: x1 - x0, h: 24 }, z0, z1, frame));
  }
  const zc = (o.z0 + o.z1) / 2,
    tabM = mat(0x2a_2d_32, { roughness: 0.5 });
  g.add(rectBox({ x: CASE.x - 26, y: y - 42, w: 26 + 40, h: 42 }, zc - 260, zc + 260, tabM));
  return g;
}
