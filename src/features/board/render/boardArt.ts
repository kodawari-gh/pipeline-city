/* oxlint-disable import/max-dependencies -- the root of the board drawing: it calls every step */
// The static motherboard drawing. Its parts: boardScene.ts (what every step works with), boardPlate.ts, boardCopper.ts, boardSlots.ts,
// boardM2.ts, boardPch.ts, boardIo.ts, boardSocket.ts, boardExtras.ts and boardDeco.ts.

import { Container } from 'pixi.js';
import type * as theme from '@/core/render/theme';
import { drawCopper, drawPads } from './boardCopper';
import { drawDeco } from './boardDeco';
import { drawExtras } from './boardExtras';
import { drawIo } from './boardIo';
import { drawM2 } from './boardM2';
import * as boardParts from './boardParts';
import { drawChipset } from './boardPch';
import { drawPlate } from './boardPlate';
import { newScene } from './boardScene';
import { drawSlots } from './boardSlots';
import { drawSocket } from './boardSocket';
import * as layout from './layout/layout';
import type { Bus } from './wiring/routes';

export { pchFixings, pchPlateau } from './boardPch';

export interface BoardArt {
  root: Container;
  /** Text labels, hidden when zoomed far out. */
  labels: Container;
  /** Routed buses (dim base is drawn here; the live layer lights them). */
  buses: Bus[];
  pal: theme.Palette;
}

export interface BoardArtOptions {
  /** Told about every part the 3D view stands up (`boardParts.Ctx.solid`). */
  solid?: boardParts.Ctx['solid'];
  /** For the far textures (the bake of the whole board, the shop's picture): see `drawCopper`. */
  far?: boolean;
}

/**
 * The static motherboard, built once per (theme, tier) and never touched per frame. Visual hierarchy: the working parts
 * (CPU, DIMMs, cooler, PSU, monitor) are drawn by their own art at full contrast; everything here is mixed toward the
 * board colour. Routing is deliberate (routes.ts); there is no random scatter. Every run of copper ends on a footprint.
 */
export function buildBoard(T: theme.Theme, tier: number, { solid, far = false }: BoardArtOptions = {}): BoardArt {
  const sc = newScene(T, tier, solid);
  const root = new Container();
  root.addChild(sc.g);

  drawPlate(sc);
  const { buses, pads } = drawCopper(sc, far);
  drawSlots(sc);
  drawM2(sc);
  drawChipset(sc);
  drawIo(sc);
  drawSocket(sc);
  drawExtras(sc);
  drawDeco(sc);

  // the pads every signal lane ends on, over the parts, so each trace visibly meets its pin
  drawPads(sc.g, pads, sc.P.via);

  // the mounting holes, last: each has a clear ring, so no trim or silkscreen line runs through a screw
  for (const [x, y] of sc.geo.holes) {
    boardParts.hole(sc, { x, y }, 66);
  }
  for (const [x, y] of layout.COOLER_HOLES) {
    boardParts.coolerHole(sc, { x, y }, layout.COOLER_HOLE);
  }

  root.addChild(sc.labels);
  return { root, labels: sc.labels, buses, pal: sc.P };
}
