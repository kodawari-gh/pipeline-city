// The metalwork inside and round the case (casedetail3d.ts): the Mini's bay frame, the fan mounts, the tray's cable holes, the door's hinges.
import { CylinderGeometry, Group, Mesh } from 'three';
import type * as threeTypes from 'three';
import { SEG, fanFlange, place, rectBox, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { CASE_D, CASE_Z, FAN_MAX, FAN_ZC } from '@/features/room/render/three/roomplan';
import { fanMounts } from '@/features/room/render/desk/props/case';
import type { CaseKind } from '@/features/room/render/shell/casedecor';
import { CASE, CASE_IN } from '../../layout/layout';
import { FRONT, flatSlot, outlinePts, plateY, shapeOf, slab } from '../casekit3d';
import type { GrommetStyle } from '../wires3d';

/**
 * The Mini's 5.25-inch bays behind its two covers: a zinc frame (two side plates with their screw slots, a top and a bottom plate, the rails between
 * the bays) and a tool-less latch per bay on the glass side.
 */
export function bayFrame(): Group {
  const g = new Group(),
    m = mat(0x4e_53_60, { metalness: 0.7, roughness: 0.4 }),
    zc = CASE_Z + CASE_D / 2,
    x0 = CASE_IN.x + CASE_IN.w - 1830,
    x1 = CASE_IN.x + CASE_IN.w;
  const ya = CASE.y + 480,
    yb = CASE.y + 1440,
    za = zc - 760,
    zb = zc + 760,
    t = 14,
    side: geometryTypes.RectLike = { x: x0, y: ya, w: x1 - x0, h: yb - ya };
  const holes = [0, 1].flatMap((k) =>
    [200, 560, 920].map((dx) => outlinePts({ x: x0 + dx, y: CASE.y + 708 + k * 470, w: 160, h: 44 }, 22)),
  );
  holes.push(outlinePts({ x: x0 + 1240, y: ya + 160, w: 420, h: yb - ya - 320 }, 60));
  for (const [z0, z1] of [
    [za, za + t],
    [zb - t, zb],
  ] as const) {
    const outline = outlinePts(side, 8);
    g.add(slab(shapeOf(outline, holes), z0, z1, m, 2));
  }
  for (const [y, k] of [
    [ya, 0],
    [yb - t, 1],
  ] as const) {
    const slot = flatSlot({ x: x0 + 300 + k * 200, z: zc - 40, w: 900, d: 80 });
    g.add(plateY(x0, x1, za + t, zb - t, y, t, [slot], m, 2));
  }
  // the rails between the bays, and their stamped tabs
  for (const z of [za + t, zb - t - 26]) {
    g.add(rectBox({ x: x0 + 80, y: CASE.y + 952, w: x1 - x0 - 160, h: 26 }, z, z + 26, m));
  }
  // a plastic latch on the glass side over each bay: a slide over the first two slots with a grip at its end (the third slot takes a screw)
  const latch = mat(0x2a_2d_32, { roughness: 0.55 });
  for (let k = 0; k < 2; k++) {
    const y = CASE.y + 640 + k * 470;
    g.add(softBox({ x: x0 + 170, y, w: 700, h: 180 }, zb, zb + 34, latch, 10));
    for (let j = 0; j < 4; j++) {
      g.add(rectBox({ x: x0 + 700 + j * 40, y: y + 30, w: 14, h: 120 }, zb + 34, zb + 44, latch));
    }
  }
  return g;
}

/**
 * The case's fan mounts where a fan's flange meets it: a thin plate behind the front wall and under the top, with the fan's throat and its four
 * screw holes, in the case's inner finish. The rear mount is the rear wall's own (`rearWall`).
 */
export function fanMountPlates(m: threeTypes.Material): Group {
  const g = new Group(),
    T = 12;
  for (const fan of fanMounts()) {
    if (fan.side === 'rear') {
      continue;
    }
    const r = fan.rect,
      top = fan.side === 'top',
      d = Math.min(top ? r.w : r.h, FAN_MAX);
    const o = place(new Mesh(fanFlange(d, T, { w: d * 1.02 }), m));
    if (top) {
      o.rotation.x = Math.PI / 2;
      o.position.set(r.x + r.w / 2, -(r.y - T / 2 - 2), FAN_ZC);
    } else {
      o.rotation.y = Math.PI / 2;
      o.position.set(r.x + r.w + T / 2 + 2, -(r.y + r.h / 2), FAN_ZC);
    }
    g.add(o);
  }
  return g;
}

/** How each kind finishes a cable hole in the tray: a rolled steel lip (the Mini), black rubber, or a brushed aluminium ring over rubber flaps (the Full tower). */
export const GROMMETS: Record<CaseKind, GrommetStyle> = {
  oem: { tone: 0x13_15_18, metal: false, flap: null },
  matte: { tone: 0x10_11_14, metal: false, flap: 0x1c_1d_22 },
  gamer: { tone: 0x14_17_1f, metal: false, flap: 0x20_24_2f },
  show: { tone: 0x9a_a0_a8, metal: true, flap: 0x17_18_1c },
};

/** Two hinge barrels on the front edge of a glass door (the Mid and the Full tower). */
export function hinges(ex: number, yTop: number, yBot: number): Group {
  const g = new Group(),
    m = mat(0x2a_2d_32, { metalness: 0.7, roughness: 0.35 });
  for (const y of [yTop + 500, yBot - 900]) {
    const o = place(new Mesh(new CylinderGeometry(24, 24, 320, SEG.post), m));
    o.position.set(ex + 6, -y, FRONT - 6);
    g.add(o);
  }
  return g;
}
