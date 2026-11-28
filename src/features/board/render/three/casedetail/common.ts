// What the case details share (casedetail3d.ts): the frame they are built into, their materials and small solids, the colour codes, and the
// rear I/O plate's extent.
import { BoxGeometry, CylinderGeometry, Mesh } from 'three';
import type * as threeTypes from 'three';
import { SEG, place } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import type { CaseKind } from '@/features/room/render/shell/casedecor';
import { BR } from '../../layout/layout';
import type * as casekit3dTypes from '../casekit3d';

/** What the details need of the case: its kind, its body's material, its accent, and the cavity's height (layout y) and depth. */
export interface Frame {
  kind: CaseKind;
  body: threeTypes.Material;
  acc: number;
  yTop: number;
  yBot: number;
  z0: number;
  z1: number;
}

export const black = (): threeTypes.MeshStandardMaterial => mat(0x05_06_08, { roughness: 0.85 });
export const steel = (): threeTypes.MeshStandardMaterial => mat(0x95_9a_a3, { metalness: 0.75, roughness: 0.38 });

/** A cylinder whose axis is world x (a thumbscrew in the rear wall, a jack): centred on the world point `at`, `len` long. */
export function drumX(
  at: { x: number; y: number; z: number },
  size: { r: number; len: number; sides?: number },
  m: threeTypes.Material,
): Mesh {
  const { r, len, sides = SEG.post } = size;
  const o = new Mesh(new CylinderGeometry(r, r, len, sides).rotateZ(Math.PI / 2), m);
  o.position.set(at.x, at.y, at.z);
  return place(o);
}

/** A span along one world axis. */
export type Range = readonly [number, number];

/** A box from its world corner values: `x`, `y` (world y up) and `z`, each from low to high. */
export function boxW(at: { x: Range; y: Range; z: Range }, m: threeTypes.Material): Mesh {
  const [x0, x1] = at.x,
    [y0, y1] = at.y,
    [z0, z1] = at.z;
  const o = new Mesh(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m);
  o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return place(o);
}

/** The sheet's tone of each kind, for its grilles and meshes. */
export const kindTone = (k: CaseKind): number =>
  ({ oem: 0x2a_2d_32, matte: 0x1c_1d_22, gamer: 0x26_2c_3c, show: 0x5a_5f_69 })[k];

/** The audio jack colour codes (PC 99): line out green, line in blue, mic pink. */
export const JACK: Record<string, number> = {
  'line-out': 0x8f_d1_4f,
  'line-in': 0x5a_a9_e6,
  mic: 0xf0_8c_b0,
};

/** The USB-A tongue's colour by the board's generation: black USB 2 (Starter, Basic), blue USB 3 (Mainstream), red USB 3.2 (Enthusiast). */
/** The USB tongue colour codes by generation: black USB 2.0, white and blue USB 3.0, red USB charging. */
export const USB_TONGUE = [0x16_17_1b, 0x16_17_1b, 0x2a_6f_dc, 0xc8_32_3c];

/** The rear I/O plate's extent: layout y (the board's I/O strip and a margin) and depth. */
export const plateSpan = (): casekit3dTypes.Span => ({
  y0: BR.io.y - 40,
  y1: BR.io.y + BR.io.h + 40,
  z0: BOARD_Z + 60,
  z1: BOARD_Z + 1240,
});
