// What covers a memory stick that is not bare (ram3d.ts): the spreader plates, the low plate's spring clips and the light bar, as the
// stick's rung of the ladder says (ramspec3d.ts).
import { Mesh } from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { place, rectBox, softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { must } from '@/core/render/must';
import { seeThrough } from '@/core/render/three/pick';
import { glowMat, light } from './fans3d';
import type * as fans3dTypes from './fans3d';
import type * as ramboard3dTypes from './ramboard3d';
import { plateFace } from './ramplate3d';
import type * as ramplate3dTypes from './ramplate3d';
import * as spec from './ramspec3d';

/** The spreader's measures: its rung, its plates' outer offset from the stick's middle, their span along it, their top and the light bar over them. */
interface Plates {
  rung: spec.Rung;
  x0: number;
  u0: number;
  u1: number;
  top0: number;
  over: number;
  /** The plates' metal, plain (the clips). */
  metal: threeTypes.Material;
}

/** Boxes of one material as one mesh, each placed where it stands (their geometry is local to their position). */
function fuse(parts: Mesh[], m: threeTypes.Material): Mesh {
  const geos = parts.map((p) => {
    const { x, y, z } = p.position;
    return p.geometry.clone().translate(x, y, z);
  });
  const merged = mergeGeometries(geos, false);
  return place(new Mesh(merged, m));
}

/** A plate's picture, but for the side it faces: brushed metal, the groove lines (one more a tier; the first is polished on the better rungs, gold on the best), a dark band under the light bar, the model. */
function picture(p: Plates, s: ramboard3dTypes.StickPlan): Omit<ramplate3dTypes.PlateIn, 'flip'> {
  const { rung, top0 } = p;
  const ink = (k: number): string => {
    if (rung.gold) {
      return '#d4af5f';
    }
    return k === 0 && rung.trim ? '#b9babf' : '#050608';
  };
  const lines = [
    ...Array.from({ length: rung.grooves }, (_, k) => ({ v: top0 - 30 - 34 * k, ink: ink(k) })),
    ...(rung.trim ? [{ v: spec.SINK + 22, ink: ink(0) }] : []),
  ];
  return {
    color: `#${rung.color.toString(16).padStart(6, '0')}`,
    L: s.L,
    top: top0,
    lines,
    band: p.over > 0 ? 8 : 0,
    text: s.label,
    textInk: rung.trim ? '#1b1e26' : '#c7ccd6',
  };
}

/** The spreader: one straight plate over each face, on a thermal pad over the chips; each plate wears one picture (`plateFace`), its edge the same. Returns their materials. */
function plates(group: threeTypes.Group, p: Plates, s: ramboard3dTypes.StickPlan): threeTypes.MeshStandardMaterial[] {
  const { rung, x0 } = p,
    { t } = rung,
    face = picture(p, s),
    chamfer = spec.stickLook(s.visual) === 'low' ? 14 : 30;
  return ([-1, 1] as const).map((side) => {
    const map = plateFace({ ...face, flip: side < 0 }),
      capM = mat(0xff_ff_ff, { map, metalness: rung.metal, roughness: rung.rough });
    const outline = spec.plateShape(p.top0, p, chamfer),
      at = { t, x: side < 0 ? s.cx - x0 - t : s.cx + x0, y: s.ys };
    const geo = spec.standing(outline, at, 1.5);
    group.add(place(new Mesh(geo, capM)));
    return capM;
  });
}

/** The spring clips over the top edge that hold the two plates. */
function clips(group: threeTypes.Group, p: Plates, s: ramboard3dTypes.StickPlan): void {
  const { x0, metal: m } = p,
    { t } = p.rung;
  const boxes = [0.3, 0.7].map((f) => {
    const rect = { x: s.cx - x0 - t, y: -(s.ys + s.L * f) - 10, w: 2 * (x0 + t), h: 20 };
    return rectBox(rect, spec.Z0 + spec.PCB_H - 8, spec.Z0 + spec.PCB_H + 4, m);
  });
  group.add(fuse(boxes, m));
}

/**
 * The light bar on the plates: one frosted diffuser that glows with the fans. It rises with the tier (`over`) (smoked: unlit, the bar reads as
 * dark acrylic, not a pale block).
 */
function lightBar(group: threeTypes.Group, p: Plates, s: ramboard3dTypes.StickPlan): fans3dTypes.Spin {
  const { x0, u0, u1 } = p,
    { t } = p.rung;
  const bar = glowMat(0xff_ff_ff, 0x2c_30_3b);
  bar.roughness = 0.85;
  const rect = { x: s.cx - x0 - t + 6, y: -(s.ys + u1 - 26), w: 2 * (x0 + t) - 12, h: u1 - u0 - 52 };
  group.add(seeThrough(softBox(rect, spec.Z0 + p.top0 - 2, spec.Z0 + spec.PCB_H + p.over, bar, 10)));
  return light(bar, undefined, 0.8);
}

/** The spreader of a stick that has one, into `group`: the materials that follow the part's state, and the light bar's spin. */
export function spreaderOf(
  group: threeTypes.Group,
  s: ramboard3dTypes.StickPlan,
): { skin: threeTypes.MeshStandardMaterial[]; spins: fans3dTypes.Spin[] } {
  const rung = must(spec.RUNGS[spec.stickTier(s.visual)], 'the rung of a stick with a spreader'),
    top0 = spec.PCB_H + rung.plate,
    over = Math.round(rung.over * spec.STICK_MM),
    metal = mat(rung.color, { metalness: rung.metal, roughness: rung.rough });
  const p: Plates = { rung, x0: spec.PCB_T / 2 + spec.CHIP_T + spec.PAD, u0: 18, u1: s.L - 18, top0, over, metal };
  const skin = plates(group, p, s);
  if (spec.stickLook(s.visual) === 'low') {
    clips(group, p, s);
  }
  return { skin, spins: over > 0 ? [lightBar(group, p, s)] : [] };
}
