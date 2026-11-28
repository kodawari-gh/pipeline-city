// What the tray and the frame of a case share (casetray3d.ts): its fixings, its CPU cut-out, the heights of its sheets.
import { Color } from 'three';
import type * as threeTypes from 'three';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import type { CaseKind } from '@/features/room/render/shell/casedecor';

/** A strap's pull tab: the case's accent, muted 70 % toward black, so the band reads as a strap and not a colour. */
export const strapTone = (acc: number): number => new Color(acc).lerp(new Color(0x10_11_14), 0.7).getHex();

/** How far the stamped panel under the board stands off the tray's sheet. */
export const PANEL = 10;
/** The hole behind the CPU's socket, clear of every standoff position (the CPU sits on the origin of every board). */
export const CPU_CUT: geometryTypes.RectLike = { x: -1500, y: -1600, w: 3000, h: 2600 };

/** A kind's screws: bare zinc in the Mini, black in the Micro and the Mid, polished in the Full tower. */
const SCREWS: Record<CaseKind, { color: number; metalness: number; roughness: number }> = {
  oem: { color: 0x95_9a_a3, metalness: 0.8, roughness: 0.36 },
  matte: { color: 0x2a_2d_32, metalness: 0.65, roughness: 0.38 },
  gamer: { color: 0x2a_2d_32, metalness: 0.65, roughness: 0.38 },
  show: { color: 0x4e_53_60, metalness: 0.8, roughness: 0.34 },
};

/** A kind's fixings: its screws, and its rivets, which take the paint of the sheet. */
export const screwM = (k: CaseKind): threeTypes.Material => {
  const { color, metalness, roughness } = SCREWS[k];
  return mat(color, { metalness, roughness });
};
export const rivetM = (k: CaseKind): threeTypes.Material =>
  mat({ oem: 0xc6_bd_9c, matte: 0x25_26_2c, gamer: 0x2b_31_42, show: 0x34_37_3e }[k], {
    metalness: 0.45,
    roughness: 0.42,
  });
