// A memory stick's board (ram3d.ts puts the stick together): the PCB with its painted face (ramface3d.ts), the chip packages on both faces
// where the 2D chips are along the stick, and their decoupling capacitors.
import { BoxGeometry, Mesh } from 'three';
import type * as threeTypes from 'three';
import { BRAND_FONT, drawLockup } from '@/core/render/brands';
import { instanced, paint, place, shareTex } from '@/core/render/three/geometry';
import { CERAMIC, mat } from '@/core/render/three/materials';
import { must } from '@/core/render/must';
import { ramChips } from '../devices';
import { ramFace } from './ramface3d';
import type * as ramface3dTypes from './ramface3d';
import { CHIP_T, CHIP_Z0, CHIP_Z1, END, PCB_H, PCB_T, SINK, Z0, pcbShape, standing } from './ramspec3d';

/** A part on the stick: its 2D place along it (`y`, `h`), the heights it spans and what it is. */
export interface StickChip {
  y: number;
  h: number;
  z0: number;
  z1: number;
  kind: ramface3dTypes.Foot['kind'];
}

/** Where a stick stands: its generation, its parts, its middle across (`cx`), its south end and length along the board. */
export interface StickPlan {
  visual: string;
  ecc: boolean;
  label: string;
  chips: readonly StickChip[];
  cx: number;
  ys: number;
  L: number;
  /** The key notch's place from the south end. */
  notchU: number;
  /** A 2D stick y (0 at its north end, DIMM_H long) as a world y. */
  wy: (y: number) => number;
}

const SIDES = [-1, 1] as const;

/**
 * The parts on a stick: the data chips on both faces where the 2D chips are along it (`ramChips`); in the gap between the two groups an ECC
 * stick has its parity chip, a DDR5 its PMIC, every stick its SPD (off to a side, clear of the runs to the others).
 */
export function stickChips(visual: string, ecc: boolean): StickChip[] {
  const Zc0 = Z0 + CHIP_Z0,
    Zc1 = Z0 + CHIP_Z1,
    d = ramChips(),
    north = must(d[3], 'the last chip of the first group'),
    gy = (north.y + north.h + must(d[4], 'the first chip of the second group').y) / 2;
  const chips: StickChip[] = d.map((c) => ({ y: c.y, h: c.h, z0: Zc0, z1: Zc1, kind: 'dram' }));
  if (ecc) {
    chips.push({ y: gy - 70, h: 140, z0: Zc0, z1: Zc1, kind: 'reg' });
  }
  if (visual === 'dimm-ddr5' || visual === 'dimm-ddr5ecc') {
    chips.push({ y: gy + (ecc ? 72 : -23), h: 46, z0: Zc0 - 120, z1: Zc0 - 70, kind: 'pmic' });
  }
  chips.push({ y: gy + (ecc ? -97 : 59), h: 22, z0: Zc0 - 170, z1: Zc0 - 140, kind: 'spd' });
  return chips;
}

/** The gold fingers on each face by generation: an SDR stick has 168 pins, a DDR2 or DDR3 240, a DDR4 or DDR5 288 (half on each face). */
const PINS: Partial<Record<string, number>> = { 'dimm-basic': 84, 'dimm-fast': 120, 'dimm-ddr3': 120 };
const stickPins = (visual: string): number => PINS[visual] ?? 144;

/**
 * The PCB: green on the bare sticks (the server sticks too), the 2D stick's navy under a spreader; its face the copper from each finger to the
 * chip it feeds (`ramFace`). Returns the edge's material.
 */
export function pcb(root: threeTypes.Group, green: boolean, s: StickPlan): threeTypes.MeshStandardMaterial {
  const { visual, ecc, label, L, notchU } = s,
    pcbColor = green ? '#1d5a3c' : '#171b23';
  const edge = mat(green ? 0x17_4a_32 : 0x12_15_1b, { roughness: 0.5 });
  // a chip's place along the PCB (u from its south end) and over its bottom edge (v)
  const foot: ramface3dTypes.Foot[] = s.chips.map((c) => ({
    u0: L + END - c.y - c.h,
    u1: L + END - c.y,
    v0: c.z0 - Z0,
    v1: c.z1 - Z0,
    kind: c.kind,
  }));
  const rank = ['DDR3', 'DDR4', 'DDR5'].find((g) => label.includes(g)) ?? 'SDR',
    pins = stickPins(visual);
  const marks = [`${rank} ${ecc ? 'ECC REG' : 'UNB'} DIMM`, `${ecc ? '9' : '8'}x 1R  ${pins * 2}P`];
  const map = ramFace(pcbColor, { L, H: PCB_H, notchU, pins, sink: SINK, foot }, marks);
  const face = mat(0xff_ff_ff, { map, roughness: 0.45, metalness: 0.1 });
  const board = standing(pcbShape(L, notchU), { t: PCB_T, x: s.cx - PCB_T / 2, y: s.ys });
  root.add(place(new Mesh(board, [face, edge])));
  return edge;
}

// ------------------------------------------------------------------ painted faces
let chipTex: threeTypes.Texture | null | undefined;

/** The data-matrix: a small square of cells. */
function matrix(c: CanvasRenderingContext2D, w: number, h: number): void {
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      if ((i * 5 + j * 3 + i * j) % 3) {
        c.fillRect(w * 0.76 + i * 5, h * 0.58 + j * 5, 4, 4);
      }
    }
  }
}

function paintChip(c: CanvasRenderingContext2D, w: number, h: number): void {
  const g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#1d1f25');
  g.addColorStop(1, '#101115');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(255,255,255,0.22)';
  c.beginPath();
  c.arc(w * 0.12, h * 0.14, 6, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.08)';
  c.lineWidth = 2;
  c.strokeRect(5, 5, w - 10, h - 10);
  const ink = 'rgba(208,216,230,0.62)';
  drawLockup(c, 'kaiju', { x: w * 0.2, y: h * 0.14, h: h * 0.13, ink });
  c.fillStyle = ink;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.font = `600 ${Math.round(h * 0.11)}px ${BRAND_FONT}`;
  c.fillText('KJ8G08BJ-DC', w * 0.2, h * 0.46);
  c.fillStyle = 'rgba(208,216,230,0.42)';
  c.font = `500 ${Math.round(h * 0.085)}px ${BRAND_FONT}`;
  c.fillText('2441  K9H3Q7', w * 0.2, h * 0.62);
  c.fillText('FBGA96  1.2V', w * 0.2, h * 0.76);
  matrix(c, w, h);
}

/** A DRAM chip's face (as wide as the chip is long, 230 by 180): black epoxy with a sheen, the pin-1 dot, the maker's lockup, a part number, a date code and a data-matrix square, laser-etched. */
function chipFace(): threeTypes.Texture | null {
  if (chipTex !== undefined) {
    return chipTex;
  }
  chipTex = shareTex(paint({ w: 256, h: 200 }, paintChip));
  return chipTex;
}

/** The middle of a chip along the board. */
export const chipMid = (s: StickPlan, c: { y: number; h: number }): number => (s.wy(c.y) + s.wy(c.y + c.h)) / 2;

/**
 * Each chip is a package: a mould with its marks and a dark rim (two draws, not six: the mould box's two x faces are one group for the printed
 * top, its four other faces one group for the sides).
 */
export function packages(root: threeTypes.Group, s: StickPlan): void {
  const top = mat(0xff_ff_ff, { map: chipFace(), roughness: 0.5 }),
    side = mat(0x13_15_18, { roughness: 0.6 });
  const face0 = PCB_T / 2;
  const items = s.chips.flatMap((c) =>
    SIDES.map((k) => ({
      x: s.cx + k * (face0 + CHIP_T / 2),
      y: chipMid(s, c),
      z: (c.z0 + c.z1) / 2,
      sx: CHIP_T,
      sy: c.h - 4,
      sz: c.z1 - c.z0 - 4,
    })),
  );
  const chipBox = new BoxGeometry(1, 1, 1);
  chipBox.clearGroups();
  chipBox.addGroup(0, 12, 0);
  chipBox.addGroup(12, 24, 1);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `instanced` is typed for one material; the mesh takes one per group
  root.add(instanced(chipBox, [top, side] as unknown as threeTypes.MeshStandardMaterial, items));
}

/** The decoupling capacitors under each DRAM chip, on both faces. */
export function capacitors(root: threeTypes.Group, s: StickPlan): void {
  const caps: { x: number; y: number; z: number; sx: number; sy: number; sz: number }[] = [];
  const under = s.chips.filter((c) => c.kind === 'dram' || c.kind === 'reg');
  for (const c of under) {
    for (const k of SIDES) {
      for (const o of [-0.3, 0.3]) {
        const x = s.cx + k * (PCB_T / 2 + 4),
          y = chipMid(s, c) + o * c.h,
          z = Z0 + CHIP_Z0 - 22;
        caps.push({ x, y, z, sx: 8, sy: 18, sz: 10 });
      }
    }
  }
  root.add(instanced(new BoxGeometry(1, 1, 1), mat(CERAMIC, { roughness: 0.55 }), caps));
}
