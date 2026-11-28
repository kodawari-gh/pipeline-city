// The memory sticks' measures, their tiers' ladder and the outlines drawn in a stick's plane (ram3d.ts puts the sticks together;
// docs/render/three.md "memory sticks").
import { ExtrudeGeometry, Matrix4, Shape } from 'three';
import type * as threeTypes from 'three';
import { SEG } from '@/core/render/three/geometry';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { DIMM_H } from '../layout/layout';

/** The socket: a housing along the stick, `SLOT_W` wide (a real one is about 6 mm) and `SLOT_H` high; the stick's fingers sink `SINK` into its groove. */
export const SLOT_W = 140,
  SLOT_H = 110;
export const TOP = BOARD_Z + SLOT_H,
  SINK = 70,
  Z0 = TOP - SINK;
/**
 * The stick. Along its face it keeps the board's length for it (`DIMM_H`: 2400 for a real 133.35 mm, `STICK_MM` units a mm) and a real stick's
 * height to it: 31.25 mm to the top edge. Across it the case's 23 units a mm, as the slot pitch: a 1.27 mm PCB, 1 mm chips, a 0.5 mm thermal pad
 * under a spreader. `END`: the gap at each end of the socket (the latches' hooks). The data chips (10 mm tall) sit in the PCB's upper band,
 * `CHIP_Z0` to `CHIP_Z1` over its bottom edge.
 */
export const STICK_MM = DIMM_H / 133.35;
export const PCB_T = 29,
  PCB_H = Math.round(31.25 * STICK_MM),
  CHIP_T = 23,
  PAD = 12,
  END = 8,
  CHIP_Z1 = PCB_H - 60,
  CHIP_Z0 = CHIP_Z1 - 180;
/** The latch: the notch its hook takes in the stick's end (height over the PCB's bottom edge, radius), and how high the latch stands. */
const NOTCH_V = Math.round(PCB_H * 0.44);
export const NOTCH_R = 16,
  LATCH_Z = Z0 + NOTCH_V + 14;
/**
 * The ladder. One straight-edged plate on every spreader; each tier up adds a step you can count: the plate grows (a low plate over the chips, then the PCB's full height), a light bar
 * rises on it (4, 7, 10, 13 mm over the PCB's top edge), a groove line is cut in the plate (one more a tier, three at most), and the metal gets better (stamped steel, dark anodised, matte black,
 * brushed gunmetal, dark titanium with a polished chamfer, titanium with gold trim). Tier 0 is the bare green stick. The ECC sticks (tiers 4 and 6) are the DDR4 and DDR5 sticks one step up.
 */
export interface Rung {
  over: number;
  plate: number;
  t: number;
  metal: number;
  rough: number;
  color: number;
  grooves: number;
  trim: boolean;
  gold: boolean;
}
export const RUNGS: Record<number, Rung> = {
  1: { over: 0, plate: -6, t: 14, metal: 0.6, rough: 0.5, color: 0x4e_53_60, grooves: 0, trim: false, gold: false },
  2: { over: 0, plate: 0, t: 18, metal: 0.6, rough: 0.45, color: 0x2a_2d_32, grooves: 1, trim: false, gold: false },
  3: { over: 4, plate: 40, t: 22, metal: 0.2, rough: 0.7, color: 0x13_15_18, grooves: 2, trim: false, gold: false },
  4: { over: 7, plate: 56, t: 26, metal: 0.8, rough: 0.3, color: 0x4e_53_60, grooves: 3, trim: false, gold: false },
  5: { over: 10, plate: 70, t: 30, metal: 0.85, rough: 0.25, color: 0x95_9a_a3, grooves: 3, trim: true, gold: false },
  6: { over: 13, plate: 84, t: 32, metal: 0.9, rough: 0.22, color: 0xb9_ba_bf, grooves: 3, trim: true, gold: true },
};
const TIERS: Partial<Record<string, number>> = {
  'dimm-basic': 0,
  'dimm-fast': 1,
  'dimm-ddr3': 2,
  'dimm-lowlat': 3,
  'dimm-ecc': 4,
  'dimm-ddr5': 5,
  'dimm-ddr5ecc': 6,
};
/** The ladder's rung of a stick (0 is the bare stick). */
export const stickTier = (visual: string): number => TIERS[visual] ?? 0;

/** bare (tier 0), a low plate (1), a full plate (2), a plate under a light bar (3 to 6). */
export type StickLook = 'bare' | 'low' | 'flat' | 'rgb';
const LOOKS: Partial<Record<number, StickLook>> = { 0: 'bare', 1: 'low', 2: 'flat' };
export const stickLook = (visual: string): StickLook => LOOKS[stickTier(visual)] ?? 'rgb';

/** How high a stick reaches over the board (its spreader or light bar included). */
export const stickTop = (visual: string): number => {
  const over = RUNGS[stickTier(visual)]?.over ?? 0;
  return Z0 + PCB_H + Math.round(over * STICK_MM);
};

/** The PCB's bottom edge over the board, and its height: a stick's real proportions are checked against them. */
export const STICK = { z0: Z0, h: PCB_H, t: PCB_T + 2 * CHIP_T } as const;

/** A shape drawn in the stick's plane (u along it, v up from the PCB's bottom edge), extruded `t` thick, turned to stand at `x` (its near face) from its south end `y`. */
export function standing(s: Shape, at: { t: number; x: number; y: number }, bevel = 0): threeTypes.BufferGeometry {
  const g = new ExtrudeGeometry(s, {
    depth: at.t,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    curveSegments: SEG.ramCurve,
  });
  // (u, v, depth) to world (x + depth, y + u, Z0 + v): a turn, so the normals hold
  return g.applyMatrix4(new Matrix4().set(0, 0, 1, at.x, 1, 0, 0, at.y, 0, 1, 0, Z0, 0, 0, 0, 1));
}

/** The PCB: the key notch in the finger edge, a round notch at each end for the latch's hook. */
export function pcbShape(L: number, notchU: number): Shape {
  const s = new Shape(),
    k = 8;
  s.moveTo(0, 0)
    .lineTo(notchU - k, 0)
    .lineTo(notchU - k, 22)
    .absarc(notchU, 22, k, Math.PI, 0, true)
    .lineTo(notchU + k, 0)
    .lineTo(L, 0);
  s.lineTo(L, NOTCH_V - NOTCH_R)
    .absarc(L, NOTCH_V, NOTCH_R, -Math.PI / 2, Math.PI / 2, true)
    .lineTo(L, PCB_H)
    .lineTo(0, PCB_H);
  s.lineTo(0, NOTCH_V + NOTCH_R)
    .absarc(0, NOTCH_V, NOTCH_R, Math.PI / 2, -Math.PI / 2, true)
    .closePath();
  return s;
}

/** A spreader plate's outline over u0..u1: a plain rectangle up to `v1` with its top corners cut at 45 degrees (`c`; the lowest rung rounds them). */
export function plateShape(v1: number, u: { u0: number; u1: number }, c: number): Shape {
  // (from just over the socket's top)
  const s = new Shape(),
    v0 = SINK + 14,
    { u0, u1 } = u;
  s.moveTo(u0, v0)
    .lineTo(u1, v0)
    .lineTo(u1, v1 - c)
    .lineTo(u1 - c, v1)
    .lineTo(u0 + c, v1)
    .lineTo(u0, v1 - c)
    .closePath();
  return s;
}
