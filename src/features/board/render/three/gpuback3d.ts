// A graphics card's backplate (see gpu3d.ts for the card's lying pose) and the PCB behind a die that shows in its cut-out, which the NPU's
// backplate shares (npu3d.ts).
import { BoxGeometry } from 'three';
import type * as threeTypes from 'three';
import { SEG, drum, instanced } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { badgeTex, brushed, decal, outlinePts, screws, shapeOf, slab } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import type * as gpu3dTypes from './gpu3d';
import { gpuDie, lookOf, uvSpan } from './gpukit3d';
import { MM, passives } from './pcbkit3d';
import type * as pcbkit3dTypes from './pcbkit3d';
import { decalMat, maskTop } from './pcbmask3d';

/** Half the side of the cut-out behind the die. */
const HOLE = 21 * MM;

/** Slots along the card's height over the power stage, east of the die. */
function backVents(die: { x: number; y: number }, x1: number): geometryTypes.RectLike[] {
  const vx0 = die.x + HOLE + 5 * MM,
    vents: geometryTypes.RectLike[] = [];
  for (let k = 0, x = vx0; k < 10 && x < x1 - 8 * MM; k++, x += 4 * MM) {
    for (const dy of [-26, 0, 26]) {
      vents.push({ x, y: die.y + dy * MM - 9 * MM, w: 2.2 * MM, h: 18 * MM });
    }
  }
  return vents;
}

/** Screws round the backplate's rim, three along the card and two on its long edges. */
function backRim(p: { x0: number; y0: number; end: number; xr: number; z: number }): casekit3dTypes.Spot[] {
  const { x0, y0, end, xr, z } = p;
  const rim: casekit3dTypes.Spot[] = [];
  for (const x of [x0 + 6 * MM, (x0 + xr) / 2, xr]) {
    for (const y of [y0 + 5 * MM, end - 6 * MM]) {
      rim.push({ x, y: -y, z });
    }
  }
  return rim;
}

/** The plate's openings: the cut-out behind the die, the long card's flow-through window (`flow`), the vents. */
function backHoles(f: gpu3dTypes.CardFrame, flow: boolean): threeTypes.Vector2[][] {
  const { x1, xe, y0, end } = f,
    die = gpuDie(f);
  const holes = [outlinePts({ x: die.x - HOLE, y: die.y - HOLE, w: 2 * HOLE, h: 2 * HOLE }, 3 * MM)];
  if (flow) {
    holes.push(outlinePts({ x: x1 + 80, y: y0 + 240, w: xe - 130 - x1 - 80, h: end - 240 - y0 - 240 }, 60));
  }
  for (const v of backVents(die, x1)) {
    holes.push(outlinePts(v, 1.1 * MM));
  }
  return holes;
}

/** The maker's name engraved toward the top edge, its tops toward the slot (it reads from the glass, over the card). */
function backName(g: threeTypes.Group, f: gpu3dTypes.CardFrame, at: { z: number; metal: boolean }): void {
  const ink = at.metal ? '#d4d9e0' : '#8d939c',
    nm = badgeTex(`gpu-back:${ink}`, 1024, 128, 'ocula', ink, null, null, { h: 0.86 });
  if (nm) {
    const name = { x: (f.x0 + f.x1) / 2 - 30 * MM, y: f.end - 21 * MM, w: 60 * MM, h: 7.5 * MM };
    g.add(decal(name, at.z, decalMat(nm, { rough: 0.35, metal: 0.5, cut: true })));
  }
}

/**
 * The backplate over the PCB's face, from `Z + 4` to `Z + backT`: brushed metal with its corners chamfered, a cut-out behind the die (the PCB's
 * capacitor array and the X bracket with its four spring screws show in it), vents over the power stage, screws round its rim and the maker's name
 * engraved; the long card's window past the PCB (`flow`), where its fins show through.
 */
export function gpuBackplate(
  g: threeTypes.Group,
  card: { visual: string; f: gpu3dTypes.CardFrame; Z: number },
  look: { backT: number; flow: boolean },
): void {
  const { visual, f, Z } = card,
    { backT, flow } = look,
    { x0, x1, xe, y0, end } = f,
    L = lookOf(visual);
  const backM = L.backMetal
    ? mat(L.back, { metalness: 0.7, roughness: 0.38, map: brushed() })
    : mat(L.back, { metalness: 0.3, roughness: 0.55 });
  const plate = { x: x0 + 40, y: y0 + 20, w: xe - 10 - x0 - 40, h: end - 10 - y0 - 20 };
  const outline = outlinePts(plate, 30, [0, 5 * MM, 12 * MM, 0]),
    shape = shapeOf(outline, backHoles(f, flow));
  g.add(uvSpan(slab(shape, Z + 4, Z + backT, backM, 3), 900));
  backName(g, f, { z: Z + backT + 0.3, metal: L.backMetal });
  dieBack(g, { key: `gpu-back:${visual}`, die: gpuDie(f), hole: HOLE, ref: 'GPU1' }, Z);
  // the screws round the plate's rim
  const xr = flow ? x1 - 8 * MM : xe - 14 * MM;
  const rim = backRim({ x0, y0, end, xr, z: Z + backT });
  g.add(screws(rim, 'z+', 1.9 * MM, mat(0x1d_1e_22, { metalness: 0.6, roughness: 0.4 })));
}

/** The capacitor array behind a die, and the row of small parts above and below it. */
function dieCaps(die: { x: number; y: number }): pcbkit3dTypes.Passive[] {
  const caps: pcbkit3dTypes.Passive[] = [];
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++) {
      caps.push({
        x: die.x + (i - 2.5) * 1.6 * MM,
        y: die.y + (j - 2.5) * 1.6 * MM,
        pkg: '0402',
        kind: 'cap',
        turn: (i + j) % 2 === 1,
      });
    }
  }
  for (let i = 0; i < 12; i++) {
    for (const s of [-1, 1]) {
      caps.push({
        x: die.x + (i - 5.5) * 1.3 * MM,
        y: die.y + s * 7.5 * MM,
        pkg: '0201',
        kind: i % 5 === 2 ? 'res' : 'cap',
      });
    }
  }
  return caps;
}

/** The X bracket over the PCB's face at `Z`, its centre boss and its four spring screws on coils. */
function springBracket(g: threeTypes.Group, seat: { die: { x: number; y: number }; hole: number }, Z: number): void {
  const { die, hole } = seat;
  const spring = mat(0x2a_2d_32, { metalness: 0.6, roughness: 0.42 }),
    arm = hole * (16 / 21),
    at = arm / Math.SQRT2;
  const leg = { x: die.x, y: -die.y, z: Z + 1.4 * MM, sx: 2 * arm + 4 * MM, sy: 3.6 * MM, sz: 0.8 * MM };
  g.add(
    instanced(new BoxGeometry(1, 1, 1), spring, [
      { ...leg, rz: Math.PI / 4 },
      { ...leg, rz: -Math.PI / 4 },
    ]),
  );
  g.add(drum({ x: die.x, y: die.y, z0: Z + MM, z1: Z + 1.9 * MM, r: 4 * MM, sides: SEG.drum }, spring));
  const coil: threeTypes.MeshStandardMaterial = mat(0x95_9a_a3, { metalness: 0.75, roughness: 0.35 }),
    xs: casekit3dTypes.Spot[] = [];
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    const x = die.x + sx * at,
      y = die.y + sy * at;
    g.add(drum({ x, y, z0: Z + 1.8 * MM, z1: Z + 3.4 * MM, r: 1.9 * MM, sides: SEG.chipRound }, coil));
    xs.push({ x, y: -y, z: Z + 3.4 * MM });
  }
  g.add(screws(xs, 'z+', 2.6 * MM, mat(0xb9_ba_bf, { metalness: 0.85, roughness: 0.3 })));
}

/**
 * The PCB behind a die, seen in a backplate's cut-out (`hole` its half-side) over the PCB's face at `Z`: the mask with its traces and vias and the
 * die's designator `ref`, the capacitor array behind the die, the X bracket and its four spring screws.
 */
export function dieBack(
  g: threeTypes.Group,
  spec: { key: string; die: { x: number; y: number }; hole: number; ref: string },
  Z: number,
): void {
  const { key, die, hole, ref } = spec;
  const win = { x: die.x - hole, y: die.y - hole, w: 2 * hole, h: 2 * hole };
  const label = { x: die.x - hole + 2 * MM, y: die.y + hole - 2.5 * MM, s: ref, mm: 1.2 };
  g.add(maskTop(key, { r: win, z: Z }, { mask: '#0d1016', trace: '#161b26', seed: 77, text: [label] }));
  passives(g, dieCaps(die), Z);
  springBracket(g, { die, hole }, Z);
}
