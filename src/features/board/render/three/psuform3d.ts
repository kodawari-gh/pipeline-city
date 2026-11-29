// The power supply's form (psu3d.ts): its box in its bay, where the inlet and the switch are on its rear, the outlines in a wall across x and
// its materials.
import type * as threeTypes from 'three';
import type { Vector2 } from 'three';
import type * as geometryTypes from '@/core/render/three/geometry';
import { CASE, PSU_FORM } from '../layout/layout';
import type * as layoutTypes from '../layout/layout';
import type * as basement3dTypes from './basement3d';
import { outlinePts } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';

export const MM = 23;
/** Each supply's form: the big ones are ATX units, the two small ones SFX. */
export const psuForm = (visual: string): layoutTypes.PsuForm => (visual === 'psu-big' ? PSU_FORM.atx : PSU_FORM.sfx);
export const isAtx = (F: layoutTypes.PsuForm): boolean => F.d === PSU_FORM.atx.d;

export type PsuBox = geometryTypes.RectLike & { z0: number; z1: number };
/** The unit's box in its bay: its rear against the rear wall, standing on the bay's floor, across the bay's middle. */
export function psuBox(u: basement3dTypes.BasementPlan['psu'], visual: string): PsuBox {
  const F = psuForm(visual),
    zc = (u.z0 + u.z1) / 2;
  return { x: u.x, y: u.y + u.h - F.h, w: F.d, h: F.h, z0: zc - F.w / 2, z1: zc + F.w / 2 };
}

/** The C14 inlet's middle on the unit's rear (layout y, depth z): halfway up, toward the glass side. */
export const inletOf = (b: PsuBox): { y: number; z: number } => ({ y: b.y + b.h / 2, z: b.z1 - 24 * MM });
/** The inlet's flange stands this far proud of the rear (the plug's face meets it); the C13 plug reaches this far back from the rear's face. */
export const FLANGE = 2 * MM;
export const PLUG_TAIL = FLANGE + 46.4 * MM;
/** Where the mains cord plugs in: the inlet's face on the supply's rear (world point), the cord leaving west. */
export function mainsInlet(p: basement3dTypes.BasementPlan, visual: string): [number, number, number] {
  const i = inletOf(psuBox(p.psu, visual));
  return [CASE.x - FLANGE, -i.y, i.z];
}

/** A span as its outline in a wall across x (`prismX`, `wallX`), with its top corners chamfered by `cut`. */
export const spanPts = (s: casekit3dTypes.Span, cut = 0): Vector2[] =>
  outlinePts({ x: s.z0, y: s.y0, w: s.z1 - s.z0, h: s.y1 - s.y0 }, s.r ?? 0, [cut, cut, 0, 0]);
/** The C13/C14 mouth (24.5 x 15.5 mm, the earth side's corners chamfered), grown by `e`, at the inlet's middle. */
export const mouth = (i: { y: number; z: number }, e: number): Vector2[] =>
  spanPts(
    { y0: i.y - 7.75 * MM - e, y1: i.y + 7.75 * MM + e, z0: i.z - 12.25 * MM - e, z1: i.z + 12.25 * MM + e },
    4 * MM + e * 0.4,
  );

/** The rocker switch's middle, beside the inlet toward the tray. */
export const switchOf = (b: PsuBox): { y: number; z: number } => ({ y: b.y + b.h / 2, z: inletOf(b).z - 27 * MM });

/** The materials the supply's parts share. */
export interface PsuMats {
  body: threeTypes.MeshStandardMaterial;
  black: threeTypes.Material;
  plastic: threeTypes.Material;
  bezel: threeTypes.Material;
  screw: threeTypes.Material;
}
