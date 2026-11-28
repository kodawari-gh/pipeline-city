// An AI card's backplate over its PCB's face and its bracket (see npu3d.ts).
import type * as threeTypes from 'three';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { badgeTex, brushed, decal, outlinePts, screws, shapeOf, slab, wallPt, wallX } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import type * as gpu3dTypes from './gpu3d';
import { dieBack } from './gpuback3d';
import { uvSpan } from './gpukit3d';
import { PLATE, RISE, npuLook, npuPlan } from './npu3d';
import type * as npu3dTypes from './npu3d';
import { MM } from './pcbkit3d';
import { decalMat } from './pcbmask3d';

/** Half the side of the cut-out over the die. */
const HOLE = 15 * MM;

/** The plate's openings: the cut-out over the die and the vents over the power stage east of it. */
function backHoles(P: npu3dTypes.NpuPlan): threeTypes.Vector2[][] {
  const { die } = P;
  const holes: threeTypes.Vector2[][] = [
    outlinePts({ x: die.x - HOLE, y: die.y - HOLE, w: 2 * HOLE, h: 2 * HOLE }, 3 * MM),
  ];
  const vents: geometryTypes.RectLike[] = [];
  for (let k = 0, x = die.x + HOLE + 5 * MM; k < 8 && x < P.fx - P.r; k++, x += 4 * MM) {
    for (const dy of [-20, 0, 20]) {
      vents.push({ x, y: die.y + dy * MM - 7 * MM, w: 2.2 * MM, h: 14 * MM });
    }
  }
  for (const v of vents) {
    holes.push(outlinePts(v, 1.1 * MM));
  }
  return holes;
}

/** The screws round the plate's rim, at depth `z`. */
function backRim(f: gpu3dTypes.CardFrame, z: number): casekit3dTypes.Spot[] {
  const { x0, xe, y0, end } = f;
  const rim: casekit3dTypes.Spot[] = [],
    xr = xe - 14 * MM;
  for (const x of [x0 + 6 * MM, (x0 + xr) / 2, xr]) {
    for (const y of [y0 + 5 * MM, end - 6 * MM]) {
      rim.push({ x, y: -y, z });
    }
  }
  return rim;
}

/**
 * The backplate over the PCB's face, from `Z + 4` to `Z + backT`: brushed, its far corners chamfered, a cut-out over the die (`dieBack`), vents
 * over the power stage east of it, the name engraved toward the top edge and screws round its rim.
 */
export function npuBackplate(
  g: threeTypes.Group,
  card: { visual: string; f: gpu3dTypes.CardFrame; Z: number },
  backT: number,
): void {
  const { visual, f, Z } = card,
    { x0, xe, y0, end } = f,
    P = npuPlan(f),
    L = npuLook(visual);
  const backM = mat(L.back, { metalness: 0.7, roughness: 0.38, map: brushed() });
  const plate = { x: x0 + 40, y: y0 + 20, w: xe - 10 - x0 - 40, h: end - 10 - y0 - 20 },
    outline = outlinePts(plate, 30, [0, 5 * MM, 12 * MM, 0]);
  const shape = shapeOf(outline, backHoles(P));
  g.add(uvSpan(slab(shape, Z + 4, Z + backT, backM, 3), 900));
  const nm = badgeTex('npu-back', 1024, 128, 'synapta', '#d4d9e0', null, null, { h: 0.86 });
  if (nm) {
    const name = { x: P.fx - 26 * MM, y: end - 19 * MM, w: 52 * MM, h: 6.5 * MM };
    g.add(decal(name, Z + backT + 0.3, decalMat(nm, { rough: 0.35, metal: 0.5, cut: true })));
  }
  dieBack(g, { key: `npu-back:${visual}`, die: P.die, hole: HOLE, ref: 'NPU1' }, Z);
  const rim = backRim(f, Z + backT);
  g.add(screws(rim, 'z+', 1.9 * MM, mat(0x1d_1e_22, { metalness: 0.6, roughness: 0.4 })));
}

/** A hexagon round a wall point (layout y and depth), `R` to its corners. */
const hexAt = (y: number, z: number, R: number): threeTypes.Vector2[] =>
  Array.from({ length: 6 }, (_, k) => wallPt(y + Math.sin((k * Math.PI) / 3) * R, z + Math.cos((k * Math.PI) / 3) * R));

/**
 * The AI card's bracket, lying (`wall.s` its plate: its depth along the lying y, its height along the lying z; `wall.x0..x1` its thickness): the
 * plate with a honeycomb cut through it over the shroud's mouth, where the blower's air leaves the case (as far as the slot's bay reaches under the
 * PCB: `SLOT_BAY`).
 */
export function npuBracket(
  cooler: { f: gpu3dTypes.CardFrame; Zp: number; ct: number },
  wall: { x0: number; x1: number; s: casekit3dTypes.Span },
  m: threeTypes.Material,
): threeTypes.Mesh {
  const { f, Zp, ct } = cooler,
    { x0, x1, s } = wall,
    P = npuPlan(f),
    R = 1.75 * MM,
    pitch = 4 * MM,
    dz = pitch * 0.866,
    holes: threeTypes.Vector2[][] = [];
  const z0 = Math.max(Zp - ct + RISE + PLATE + 0.6 * MM + R, s.z0 + 20 + R),
    z1 = Zp - 0.8 * MM - R,
    y0 = P.ya + 2 * MM + R,
    y1 = P.yb - 3 * MM - R;
  for (let j = 0, z = z0; z <= z1; j++, z += dz) {
    for (let y = y0 + (j % 2 ? pitch / 2 : 0); y <= y1; y += pitch) {
      holes.push(hexAt(y, z, R));
    }
  }
  return wallX(x0, x1, s, holes, m);
}
