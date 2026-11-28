// The expansion cards' measures: their thicknesses, how high they stand, how long they are and their bracket's span (card3d.ts builds them).
import { CARD_LEN, cardRect } from '@/core/render/accelart';
import type * as geometryTypes from '@/core/render/three/geometry';
import { nicFaceRect } from '@/features/network/render/nic/niclayout';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { BD, NIC_LEN, nicY } from '../layout/layout';
import type * as cardtypes from './cardtypes3d';
import type * as casekit3dTypes from './casekit3d';
import { gpuDie } from './gpukit3d';
import { npuPlan as npuShroud } from './npu3d';
import type * as routerboard3dTypes from './routerboard3d';

/** The hinge: along the slot's centre line, over the slot and its latch (lying flat, the card clears them). The PCB's face (the 2D art) is on this plane, the PCB under it. */
export const HINGE_Z = BOARD_Z + 250;
export const PCB_T = 24,
  BACK_T = 18,
  BRACKET_T = 24;
/** How far over the mask's face a NIC's lit copper stands (layout units: under 0.1 mm, below every part's body). */
export const TRACE_LIFT = 2;
/** Real millimetres in layout units (the case's scale, docs/PC_PARTS.md). */
export const MM = 23;
/** How far the backplate of a GPU or an AI card stands off the PCB's face, over the packages (4 mm: a lidded package stands 2.4). */
export const LIFT = 4 * MM;
/**
 * How far a card stands out of its slot, from the hinge (11 mm over the board) to its top edge: an AI card is full height (111 mm over the board),
 * a GPU's cooler stands taller than its bracket (126 mm), as most do, and a NIC is low profile (69 mm) on a full-height bracket.
 */
export const STAND: Record<cardtypes.CardKind, number> = { gpu: 2650, npu: 2300, nic: 1320 };
/**
 * Where a part of the card's flat pose (its layout rect `r` and the depth `zTop` of its top, as the card is built) is once the card stands in slot `slot`: the hinge turns it a quarter,
 * so a point's height over the PCB is its height over the board's slot line, and its distance south of the line is its depth toward the glass. A `Lying`, as the router board's parts
 * (a face that looks up, its east-west span, its middle's depth, the depth it covers, the world height of its top).
 */
export const standIn = (slot: number, r: geometryTypes.RectLike, zTop: number): routerboard3dTypes.Lying => {
  const y0 = nicY(slot);
  return { x: r.x, w: r.w, z: HINGE_Z + (r.y + r.h / 2 - y0), d: r.h, y: -y0 + (zTop - HINGE_Z) };
};
/** The top of every bracket (a full-height one, folded over just past a full-height card's edge); the case's slot openings match it. */
export const BRACKET_TOP = HINGE_Z + STAND.npu + 60;
/**
 * A slot's bay, standing: how far its bracket plate (and the rear wall's opening behind it, `casedetail3d.ts`) reaches north of the slot's line, over a NIC's jacks that stand 13.5 mm on the PCB's
 * top face, and south of it, over a GPU's outputs under the PCB. The bays tile the slots' pitch with a rib of 20 between them.
 */
export const SLOT_BAY = { north: 355, south: 325 };
/**
 * A slot's bracket plate, standing (layout y and depth, its slot's line at `y0`): one size for every card and for a blank, a margin round the
 * slot's opening in the rear wall (`casedetail3d.ts`), as a real full-height bracket does not follow the card's size.
 */
export const bracketSpan = (y0: number): casekit3dTypes.Span => ({
  y0: y0 - SLOT_BAY.north,
  y1: y0 + SLOT_BAY.south,
  z0: BOARD_Z + 80,
  z1: BRACKET_TOP,
});

/**
 * Each card's real build in mm: its length, and its cooler's thickness under the PCB. The PCB is the 2D card's; a GPU's cooler runs on past it
 * (its end fan blows through a window in the backplate, as on most cards), an AI card's PCB and blower shroud run its full length. The board's
 * slots are 30 mm apart (1.5 real slots) and a card may stand in the next slot, so a cooler stays inside its pitch: slim cards, where a real GPU is
 * often two or three slots thick. Every card ends west of the cable gutter of the smallest case that takes it (`fit.test.ts`).
 */
const BUILD: Partial<Record<string, { len: number; cooler: number }>> = {
  'gpu-1': { len: 170, cooler: 20 },
  'gpu-2': { len: 200, cooler: 22 },
  'gpu-3': { len: 290, cooler: 24 },
  'npu-1': { len: 170, cooler: 19 },
  'npu-2': { len: 200, cooler: 19 },
};
/** How thick a card's parts stand under its PCB: a GPU's or an AI card's cooler; a NIC's solder side (the tails of its pins in solder, the sink's push pins' tips, 2.2 mm at most). */
export const coolerT = (kind: cardtypes.CardKind, visual: string): number =>
  kind === 'nic' ? 2.2 * MM : (BUILD[visual]?.cooler ?? 20) * MM;
/** A card's length in 3D from the board's west edge: the 2D card's, or its real build's where that is longer. */
export const lenOf = (kind: cardtypes.CardKind, visual: string): number =>
  kind === 'nic' ? (NIC_LEN[visual] ?? 1500) : Math.max(CARD_LEN[visual] ?? 1500, (BUILD[visual]?.len ?? 0) * MM);

/** The outline of a card in PCIe slot `slot`. */
export function outlineOf({ kind, visual, slot }: cardtypes.CardSlot): cardtypes.CardOutline {
  const y0 = nicY(slot),
    r = kind === 'nic' ? nicFaceRect(slot, visual) : cardRect(slot, visual);
  const L = kind === 'nic' ? (NIC_LEN[visual] ?? 1500) : (CARD_LEN[visual] ?? 1500);
  const base = {
    x0: BD.x,
    x1: BD.x + L,
    xe: BD.x + lenOf(kind, visual),
    y0,
    top: r.y,
    south: r.y + r.h,
    end: y0 + STAND[kind],
    r,
  };
  // (a GPU's or an AI card's PCB carries its dies, which stand where the cooler's base is: the face reaches past them)
  if (kind !== 'nic') {
    const dieY = kind === 'gpu' ? gpuDie(base).y : npuShroud(base).die.y;
    base.south = Math.max(base.south, dieY + 12 * MM);
  }
  return base;
}
