/* oxlint-disable import/no-mutable-exports -- live bindings: `placeBays` reassigns them on each layout tier */
// The drive cages and the fan hub beside them (live bindings: reassigned by `placeBays`).

import * as base from './base';
import { BASE_BAYS } from '../../sim/airflow';

type Rect = base.Rect;

/**
 * The drive bays: two cages along the case's front, east of the cable gutter, one over the other (cell i = slot sata<i>; the case's bays,
 * `CASE_BAYS`, those beyond the board's SATA ports are locked). The basement's cage under the shroud holds the first `BASE_BAYS`, out of the front
 * fans' air as a real one, so the first drives cost the case no air; the main cage on the shroud holds the rest, its bottom in line with the board's.
 * Each cage top down, as the board's ports (the 2D's cables cross only from one cage to the other). `BAY` is the main cage's outline.
 */
export let BAY: Rect = { x: 4180, y: 2700, w: 880, h: 1230 };
export let BAY_CELLS: Rect[] = [];
/** Drive bays each case has (the Mini has room for four drives, the Full tower eight): a bay beyond the board's SATA ports is locked. */
const CASE_BAYS = [4, 6, 6, 8];
/** Cell size and pitch in the cage (the drive art is drawn at its design size, 700 x 500, and scaled to the cell). */
export const CELL_W = 1050,
  CELL_H = 725,
  CELL_PITCH = 785;
/** x of the SATA power lead that runs up the cage's west side (from the PSU), and the cage's west edge. */
export let POWER_LEAD_X = 4070;
/**
 * The fan hub in the basement (on the tray sheet west of the basement's drive cage, where the shroud's side is open): a small board that feeds every
 * case fan. It takes power on a SATA socket on its west edge (`HUB_POWER_Y` is the socket's y), its control from the board's SYS_FAN header over a
 * cable that runs under the board (see `fanTrunkArt` in case.ts), and sends a cable to each fan, which goes behind the tray through `FAN_SLOT` (under the shroud's top).
 */
export let FAN_HUB: Rect = { x: 4180, y: 3000, w: 1100, h: 520 };
export let FAN_SLOT: Rect = { x: 4240, y: 2800, w: 980, h: 70 };
export let HUB_POWER_Y = 3200;
/**
 * Where a drive's SATA data cable runs (`sataCablePath` in case.ts): out of the board port east, along the port's row to its own
 * column (`col`, west to east in port order, east to west for the basement's cage, so no two cables of a cage cross), up or down the column to the drive's data plug (cell y + `plug`) and
 * east into it. The columns sit between the PSU cables' gutter and the cage.
 */
export let SATA_LINK: { plug: number; col: number }[] = [];

/** The cage's cells sit this far east of the case's board area. */
export const cageXOf = (east: number): number => east + 800 + base.GUTTER_EXTRA;

/**
 * The bays, each cage top down: the basement's on its floor (basement3d's floor, 150 over the case's bottom; its cage stands on it), then the main
 * cage's, bottom-aligned with the board.
 */
export function placeBays({ cg, east, south }: base.TierFrame): void {
  const cells = CASE_BAYS[cg.tier] ?? cg.sata.length,
    main = cells - BASE_BAYS,
    cageX = cageXOf(east),
    floor = south + 1600 + (base.BASE_GROW[cg.tier] ?? 0);
  const cellY = (i: number): number =>
    i < BASE_BAYS
      ? floor - 60 - CELL_H - (BASE_BAYS - 1 - i) * CELL_PITCH
      : south - 100 - CELL_H - (cells - 1 - i) * CELL_PITCH;
  BAY_CELLS = Array.from({ length: cells }, (_, i) => ({ x: cageX, y: cellY(i), w: CELL_W, h: CELL_H }));
  const y0 = cellY(BASE_BAYS);
  BAY = { x: cageX - 160, y: y0 - 110, w: CELL_W + 240, h: (main - 1) * CELL_PITCH + CELL_H + 190 };
  POWER_LEAD_X = cageX - 130;
  FAN_HUB = { x: cageX - 1300, y: south + 470, w: 1140, h: 780 };
  FAN_SLOT = { x: FAN_HUB.x + 60, y: FAN_HUB.y - 180, w: FAN_HUB.w - 120, h: 70 };
  HUB_POWER_Y = south + 760;
  // (a cable down to the basement's cage keeps east of the one under it: those columns run the other way)
  SATA_LINK = BAY_CELLS.map((_, i) => ({
    plug: 202,
    col: east + 510 + base.GUTTER_EXTRA + (i < BASE_BAYS ? BASE_BAYS - 1 - i : i) * 22,
  }));
}
