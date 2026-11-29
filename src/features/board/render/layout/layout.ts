// World layout (arbitrary pixel units at zoom 1). The CPU socket sits at the origin on every board.
//
//   monitor | motherboard (IO on its west edge, power connectors on its east / top edges) | cable gutter
//           |            PSU shroud below, full width of the board plus the gutter           |
//
// Everything on the board is placed here on purpose (no random scatter); buses are routed in routes.ts.
// The parts: boardBind.ts (CPU and board), psuBind.ts, bayBind.ts (drive cages, fan hub), caseBind.ts, deskBind.ts (monitor, wall and
// desk props, rear ports); base.ts holds what they share. Import from here.
//
// Boards are different form factors (`boardlayout.ts`): the geometry that depends on the board tier is a **live binding** (`export let`)
// that `setLayoutTier(tier)` reassigns. The renderer calls it first thing when it builds a scene, so every importer sees the current
// tier's rectangles; never copy one of these into a module-level constant.

import * as boardlayout from './boardlayout';
import { placeBoard } from './boardBind';
import { placePsu } from './psuBind';
import { cageXOf, placeBays } from './bayBind';
import { placeCase } from './caseBind';
import { placeDesk } from './deskBind';

export { type Rect, rng, BOARD_SEED, WALL_T } from './base';
/* oxlint-disable oxc/no-barrel-file -- this file is the one entry to the split layout; every importer needs all of it */
export * from './boardBind';
export * from './psuBind';
export * from './bayBind';
export * from './caseBind';
export * from './deskBind';
/* oxlint-enable oxc/no-barrel-file */
export { BASE_BAYS } from '../../sim/airflow';

/** Point every tier-dependent binding at this tier's board (call before building anything). */
export function setLayoutTier(tier: number, caseTier: number = tier): void {
  const g = boardlayout.geoOf(tier),
    cg = boardlayout.geoOf(Math.max(tier, caseTier));
  // the lower compartment and the case follow the board: the PSU shroud runs under the board and the cable gutter, the drive bay
  // sits at its east end, the case closes round them
  const frame = { g, cg, east: cg.bd.x + cg.bd.w, south: cg.bd.y + cg.bd.h };
  placeBoard(frame);
  placePsu(frame);
  placeBays(frame);
  placeDesk(placeCase(frame, cageXOf(frame.east)));
}
setLayoutTier(2);
