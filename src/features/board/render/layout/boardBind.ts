// The CPU (the same on every board) and the board of the current tier (live bindings: reassigned by `placeBoard`, from setLayoutTier).

import * as boardlayout from './boardlayout';
import * as base from './base';

type Rect = base.Rect;

// ---- CPU: package, die, floorplan (centred on the origin) ----
/**
 * The die floorplan's own frame (docs/DIE.md): the die view draws its blocks, wires and text in these units. On the board the die is drawn
 * at `CPU_S` of it (a real package's proportion to the board), about the origin: `DIE` is where it lands.
 */
/* oxlint-disable import/no-mutable-exports -- live bindings: `placeBoard` reassigns them on each layout tier */
export const DIE_PLAN: Rect = { x: -710, y: -565, w: 1420, h: 1130 };
export const CPU_S = 0.7;
/** A rect of the die's frame where it lands on the board. */
const onBoard = (r: Rect): Rect => ({ x: r.x * CPU_S, y: r.y * CPU_S, w: r.w * CPU_S, h: r.h * CPU_S });
export const DIE: Rect = onBoard(DIE_PLAN);
/** The package (its pad rows on the 20 grid, `pkgPads`). */
export const PKG: Rect = { x: -630, y: -530, w: 1260, h: 1060 };
/** The cooler plate that sits on the package. */
export const COOLER: Rect = { x: -790, y: -690, w: 1580, h: 1380 };
/** Socket frame is PKG grown by this much; buses start at its edge. */
export const SOCKET_E = 46;
/** The printed keep-out round the socket frame (the art's corner brackets): no part stands in it. */
export const SOCKET_KEEP = 74;
/**
 * The cooler's four mounting holes round the socket (every tier: a cooler fits every board), their drill and plated ring radius. A cooler's
 * backplate threads its standoffs through them (`cooler3d.ts`); the board's lanes and parts keep `COOLER_HOLE.keep` clear of each.
 */
export const COOLER_HOLES: readonly (readonly [number, number])[] = [
  [-920, -860],
  [920, -860],
  [-920, 860],
  [920, 860],
];
export const COOLER_HOLE = { r: 38, ring: 54, keep: 62 } as const;

// The floorplan of the die (blocks, links) is per architecture: cpuplans.ts, drawn by dieart.ts / dieview.ts (docs/DIE.md).

// ---- the board of the current tier ----
const bound = (rs: Rect[]): Rect => {
  if (rs.length === 0) {
    return base.EMPTY;
  }
  const x0 = Math.min(...rs.map((r) => r.x)),
    y0 = Math.min(...rs.map((r) => r.y));
  return { x: x0, y: y0, w: Math.max(...rs.map((r) => r.x + r.w)) - x0, h: Math.max(...rs.map((r) => r.y + r.h)) - y0 };
};

export type RegionId =
  'vrm' | 'dvrm' | 'pcie' | 'chip' | 'io' | 'atx' | 'cpw' | 'm2' | 'sata' | 'hex' | 'qr' | 'audio' | 'bat';

/** The tier's geometry (every rect of the board). */
export let GEO: boardlayout.TierGeo = boardlayout.geoOf(2);
export let BD: Rect = GEO.bd;
/** Named board regions, for hover and for the art. A region the tier lacks is an empty rect (see `REGIONS`, which skips it). */
export let BR: Record<RegionId, Rect> = regionsOf(GEO);
/** The board tier and the case tier the layout is set to. The case holds boards up to its tier: it is as big as the biggest board it holds. */
export let LAYOUT_TIER = 2;
export let LAYOUT_CASE = 2;
/** The board area of the case (the outline of the biggest board it holds): the motherboard tray, the cable gutter and the front fans follow it. */
export let CASE_BD: Rect = GEO.bd;

function regionsOf(g: boardlayout.TierGeo): Record<RegionId, Rect> {
  return {
    vrm: g.vrm,
    dvrm: g.dvrm,
    pcie: bound(g.pcie),
    chip: g.chip,
    io: g.io,
    atx: g.atx,
    cpw: g.cpw,
    m2: bound(g.m2),
    sata: bound(g.sata),
    hex: g.hex ?? base.EMPTY,
    qr: g.qr ?? base.EMPTY,
    audio: g.codec,
    bat: g.bat,
  };
}

// ---- DIMM, PCIe ----
/** One DIMM socket (up to 8, one bank east of the CPU; a tier fills as many as it has). */
export const DIMM_X = (i: number): number => GEO.dimm[i]?.rect.x ?? 0;
export const DIMM_Y = (i: number): number => GEO.dimm[i]?.rect.y ?? 0;
export const DIMM_W: number = boardlayout.DIMM_W0,
  DIMM_H: number = boardlayout.DIMM_H0;
/** M.2 connectors (slots m20, m21, ...), top to bottom. */
export let M2_SLOTS: Rect[] = GEO.m2;
/** PCIe slots (x16, x8, x4, x1 looks); a tier has the first ones. */
export let PCIE_RAILS: Rect[] = GEO.pcie;

// ---- VRM: one block north of the CPU with up to six phases, a PWM controller and the heatsink pad ----

/** One phase block (MOSFETs, choke, capacitors), left to right. */
export const vrmPhase = (i: number): Rect => GEO.vrmPhases[i] ?? base.EMPTY;
/** Where a VRM heatsink bolts on: over the MOSFET strip of all phases (slot `vrm-sink0`). */
export let VRM_SINK: Rect = GEO.vrmSink;
/** One phase block of the memory (DRAM) VRM, left to right (up to five; a tier fills the first ones). */

/** Where a memory VRM heatsink bolts on: over the MOSFET row of the DRAM phases (slot `ram-sink0`). */
export let RAM_SINK: Rect = GEO.dSink;
/** The square of the 40 mm fan a sink can carry (over the CPU regulator's sink, over the memory regulator's). */
export let VRM_FAN: Rect = GEO.vrmFan,
  RAM_FAN: Rect = GEO.dFan;
/** The power-good light of the VRM. */
export let VRM_LED: boardlayout.TierGeo['vrmLed'] = GEO.vrmLed;

/** Board port rect for SATA index i. */
export const sataPort = (i: number): Rect => GEO.sata[i] ?? base.EMPTY;

/** Point the board's bindings at this tier's board. */
export function placeBoard({ g, cg }: base.TierFrame): void {
  GEO = g;
  LAYOUT_TIER = g.tier;
  LAYOUT_CASE = cg.tier;
  CASE_BD = cg.bd;
  BD = g.bd;
  BR = regionsOf(g);
  PCIE_RAILS = g.pcie;
  M2_SLOTS = g.m2;
  VRM_SINK = g.vrmSink;
  RAM_SINK = g.dSink;
  VRM_LED = g.vrmLed;
  VRM_FAN = g.vrmFan;
  RAM_FAN = g.dFan;
}
