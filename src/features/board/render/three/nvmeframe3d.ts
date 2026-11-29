// The NVMe stick's look and frame (see the header of nvme3d.ts): its depths, its places in mm and its outline's key.
import type * as geometryTypes from '@/core/render/three/geometry';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { MM } from './pcbkit3d';

/** How a stick looks: its name and capacity (the label's print), and whether it wears a heat sink. */
export interface NvmeLook {
  name: string;
  capacityBytes: number;
  heatsink: boolean;
}

/** The stick's depths: its board's underside and top (0.8 mm on a 1.8 mm standoff), the top of its heat sink (9 mm over the motherboard). */
export const NVME_Z = { pcb: BOARD_Z + 42, top: BOARD_Z + 60, sink: BOARD_Z + 208 } as const;

/** The M key: a 1.2 mm slot into the finger edge, 5 mm from the south edge, between top pads 29 and 33 (its centre from the north edge, half its width, its depth). */
export const KEY = { y: 389, w: 14, d: 80 } as const;

/** The stick's extent: from the finger edge to the notch's end, north to south. */
export interface Stick {
  X0: number;
  X1: number;
  Y0: number;
  Y1: number;
}

/** A rectangle on the stick, its corner and size in mm from the finger edge and the north edge. */
export const stickRect = (
  s: Stick,
  [x, y]: readonly [number, number],
  [w, h]: readonly [number, number],
): geometryTypes.RectLike => ({
  x: s.X0 + x * MM,
  y: s.Y0 + y * MM,
  w: w * MM,
  h: h * MM,
});

/** Where the packages stand on the stick. */
export const stickParts = (
  s: Stick,
): {
  pmic: geometryTypes.RectLike;
  ind: geometryTypes.RectLike[];
  ctrl: geometryTypes.RectLike;
  xtal: geometryTypes.RectLike;
  dram: geometryTypes.RectLike;
  nand: [geometryTypes.RectLike, geometryTypes.RectLike];
} => ({
  pmic: stickRect(s, [3.7, 9.75], [2.5, 2.5]),
  ind: [1.4, 4, 16, 18.6].map((y) => stickRect(s, [3.75, y], [1.6, 2])),
  ctrl: stickRect(s, [7, 4.5], [13, 13]),
  xtal: stickRect(s, [8.6, 1.3], [2, 1.6]),
  dram: stickRect(s, [21.5, 4.5], [8, 10.35]),
  nand: [stickRect(s, [31, 5], [18, 12]), stickRect(s, [51.5, 5], [18, 12])],
});

export type StickParts = ReturnType<typeof stickParts>;
