/* oxlint-disable import/no-mutable-exports -- live bindings: `placeCase` reassigns them on each layout tier */
// The PC case: chassis around the board and the PSU, with the front/top panel and its fans (live bindings: reassigned by `placeCase`).

import * as boardlayout from './boardlayout';
import * as base from './base';
import { caseForm } from './psuBind';
import { CASE_TIERS } from '../../sim/specs';
import { setCaseDepth } from '@/features/room/render/three/roomplan';

type Rect = base.Rect;

/** The top of the case before a tier places it. */
const CASE_TOP = -3400;
/** Outer chassis. West wall at the rear I/O (keys and the HDMI cable pass through it), the front (panel, bay, power) is east. */
export let CASE: Rect = { x: boardlayout.IO_X, y: CASE_TOP, w: 9060, h: 7350 };
/** Inside of the chassis (glass area plus the PSU compartment). */
export let CASE_IN: Rect = { x: boardlayout.IO_X + base.WALL_T, y: CASE_TOP + 400, w: 8740, h: 6690 };
/** Top panel strip: brand, vents, disk LED, status lights, power button. */
export let CASE_PANEL: Rect = { x: boardlayout.IO_X, y: CASE_TOP, w: 9060, h: 400 };
/** The glass side window: motherboard area. */
export let CASE_GLASS: Rect = { x: boardlayout.IO_X + base.WALL_T, y: CASE_TOP + 400, w: 8740, h: 5250 };
/** Power button on the top panel and the status lights beside it. */
export let POWER_BTN: { x: number; y: number; r: number } = { x: 4660, y: CASE_TOP + 200, r: 130 };
export let CASE_LEDS: { y: number; on: number; off: number; err: number; disk: number } = {
  y: CASE_TOP + 200,
  on: 4180,
  off: 4300,
  err: 4420,
  disk: 3900,
};
/** The power supply's east face in the basement (basement3d.ts `psu`, at the case's back corner): the hub's power lead comes from it. */
export let PSU_FACE_X = 0;
/** The fans the case carries, seen edge-on (case.ts): the rear exhaust inside the rear wall, beside the I/O plate across the case's depth and level with the CPU, the top fans under the top panel. */
export let REAR_FAN: Rect = { x: boardlayout.IO_X + base.WALL_T, y: -1260, w: 440, h: 2120 };
/** Whether the case carries the rear fan: the sim gives the Mini no rear mount, so it has a punched exhaust grille over the same round opening. */
export let REAR_FAN_FITTED = true;
export let TOP_FANS: Rect[] = [];
/** The fan mounts the cases have on the top and the front (mini, micro, mid, full tower), from the sim's `CASE_TIERS`. */
const TOP_FAN_COUNT = CASE_TIERS.map((c) => c.fans.top);
export const FRONT_FAN_COUNT: number[] = CASE_TIERS.map((c) => c.fans.front);
/** A fan's frame side from its size in mm (23 units a mm: a 92 mm fan is 2120). */
export const fanLen = (mm: number): number => Math.round((mm * 23) / 20) * 20;
/**
 * Every fan mount of a case takes one size (the sim's `fanSize`): a frame this thick (a 25 mm fan, `fanDepth`, `TOP_FAN_T`) and this long on each
 * side (front, top and rear), so a fan reads the same wherever it sits. The first top fan stands clear of the rear fan by a radiator's end tank (`TOP_FAN_X0`).
 */
export let FAN_LEN: number = fanLen(92);
let TOP_FAN_PITCH = FAN_LEN + 80;
let TOP_FAN_X0 = -1625;
/**
 * A radiator's core by grade (slim, thick, big: 27, 36 and 45 mm thick, as the cooling it adds; 27 mm is an all-in-one loop's), `RAD_GAP` inboard
 * of the fans of its side. Each side with fan mounts keeps room for the thickest inboard of its fans (`RAD_ROOM`), and for an end tank past the fans
 * at each end (`RAD_TANK`: 17 mm).
 */
export const RAD_T = [621, 828, 1035] as const,
  RAD_GAP = 20,
  RAD_ROOM: number = RAD_GAP + RAD_T[2],
  RAD_TANK = 400;
/** Where the rear fan ends (layout y): above the first expansion slot and its retention bar, whatever its size. */
const REAR_FAN_END = 860;
/** The 3D drive cage's length along the case (drivecage3d.ts): a 3.5 in. drive lies across it on its tray, 109 mm with the walls; the 2D cells sit at its west end. */
export const CAGE_W = 2500;
/** Width of a front fan module (seen edge-on) east of the cage: a fan's thickness (`TOP_FAN_T`). */
export const FAN_W: number = base.TOP_FAN_T;
/** How far under the Mini's top its front fans start: under the bay covers of its face. */
export const MINI_FAN_Y = 1880;

/** The case's size follows its tier: the glass's east edge, the case's east wall, its top and its bottom. */
export interface CaseEdges {
  glassEast: number;
  ce: number;
  top: number;
  bottom: number;
}

function mountsOf(tier: number): (typeof CASE_TIERS)[number] {
  const mounts = CASE_TIERS[tier];
  if (!mounts) {
    throw new Error(`no case of tier ${tier}`);
  }
  return mounts;
}

/**
 * The case's top: over the board's head room (the 8-pin cable's); over the front stack, from the top (a radiator's end tank over and under the
 * fans, room under it for the last fan's cable stub, over the case's inner floor: the Mini's fans start under the bay covers of its face,
 * `frontFanRects`); and with top fans over their stack (the fans and a radiator's room under them, clear of the tall parts at the board's top
 * edge, the VRM and memory sinks of every board the case holds and their fans: the radiator hangs in front of the board's top strip, above the low parts)
 */
function caseTop({ cg, south }: base.TierFrame): number {
  const mounts = mountsOf(cg.tier),
    nf = mounts.fans.front,
    stack = (cg.tier === 0 ? MINI_FAN_Y : 440 + RAD_TANK) + nf * FAN_LEN + (nf - 1) * 20 + RAD_TANK + 100;
  const tall = Math.min(
    ...Array.from({ length: cg.tier + 1 }, (_, t) => {
      const tg = boardlayout.geoOf(t);
      return Math.min(tg.vrmSink.y, tg.dSink.y, tg.vrmFan.y, tg.dFan.y);
    }),
  );
  const headTop = mounts.fans.top > 0 ? tall - 60 - (40 + base.TOP_FAN_T + RAD_ROOM) - 400 : Infinity;
  return Math.min(cg.bd.y - (cg.tier === 0 ? 350 : 500) - 400, south + 1490 - stack, headTop);
}

/** The front fans stand in front of the cage (its 3D length, `CAGE_W`) with a radiator's room between (`RAD_ROOM`), the perforated front panel closes the glass. */
function caseEdges(frame: base.TierFrame, cageX: number): CaseEdges {
  const glassEast = cageX + CAGE_W + 70 + RAD_ROOM + FAN_W + 20 + 170;
  return {
    glassEast,
    ce: glassEast + 160,
    top: caseTop(frame),
    bottom: frame.south + 1750 + (base.BASE_GROW[frame.cg.tier] ?? 0),
  };
}

function placeChassis({ cg, south }: base.TierFrame, { glassEast, ce, top, bottom }: CaseEdges): void {
  const caseW = ce - boardlayout.IO_X,
    grow = base.BASE_GROW[cg.tier] ?? 0;
  CASE = { x: boardlayout.IO_X, y: top, w: caseW, h: bottom - top };
  CASE_IN = {
    x: boardlayout.IO_X + base.WALL_T,
    y: top + 400,
    w: glassEast - (boardlayout.IO_X + base.WALL_T),
    h: south + 1490 + grow - (top + 400),
  };
  PSU_FACE_X = CASE_IN.x + 20 + caseForm(cg.tier).d;
  CASE_GLASS = { x: CASE_IN.x, y: top + 400, w: CASE_IN.w, h: south + 50 - (top + 400) };
  CASE_PANEL = { x: boardlayout.IO_X, y: top, w: caseW, h: 400 };
  POWER_BTN = { x: ce - 600, y: top + 200, r: 130 };
  CASE_LEDS = { y: top + 200, on: ce - 1080, off: ce - 960, err: ce - 840, disk: ce - 1360 };
}

function placeCaseFans(tier: number): void {
  REAR_FAN = { x: CASE_IN.x, y: REAR_FAN_END - FAN_LEN, w: FAN_W, h: FAN_LEN };
  REAR_FAN_FITTED = tier >= 1;
  TOP_FAN_X0 = REAR_FAN.x + REAR_FAN.w + 40 + RAD_TANK;
  TOP_FANS = Array.from({ length: TOP_FAN_COUNT[tier] ?? 0 }, (_, k) => ({
    x: TOP_FAN_X0 + k * TOP_FAN_PITCH,
    y: CASE_IN.y + 40,
    w: FAN_LEN,
    h: base.TOP_FAN_T,
  }));
}

/** The case closes round the board, the basement and the drive cage at `cageX`; its edges back. */
export function placeCase(frame: base.TierFrame, cageX: number): CaseEdges {
  const { tier } = frame.cg;
  // the case's fan size sets the mounts' length and the case's depth
  FAN_LEN = fanLen(mountsOf(tier).fanSize);
  TOP_FAN_PITCH = FAN_LEN + 80;
  setCaseDepth(tier, FAN_LEN);
  const edges = caseEdges(frame, cageX);
  placeChassis(frame, edges);
  placeCaseFans(tier);
  return edges;
}
