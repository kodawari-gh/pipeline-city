/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The bottom of the board drawing: the plate, the rear I/O's shield plate, the ground plane, the power pours and the regulators' areas.

import { box, lgrad, mix } from '@/core/render/ink';
import type { Scene } from './boardScene';
import { must } from './layout/geoBase';
import * as layout from './layout/layout';
import { shieldSheet } from './layout/ports';
import { stitch } from './passiveParts';
import * as routes from './wiring/routes';

/** A soft shadow on the tray, the substrate and an edge bevel (the mounting holes go on last, over any trim). */
function substrate({ g, P }: Scene): void {
  const { x, y, w, h } = layout.BD;
  box(g, x + 22, y + 34, w, h, 120, { fill: '#000000', fa: 0.32 });
  // the solder mask: lit from the top left (the lamp's side), a little deeper toward the bottom right
  g.roundRect(x, y, w, h, 120)
    .fill(lgrad(mix(P.board, '#ffffff', 0.07), mix(P.board, '#000000', 0.26), { to: [1, 1] }))
    .stroke({ width: 12, color: P.edge });
  box(g, x + 70, y + 70, w - 140, h - 140, 90, { stroke: P.edge, lw: 4, sa: 0.5 });
  // the bevel: a lit edge on the top and west sides, a shaded one on the bottom and east
  g.moveTo(x + 120, y + 9)
    .lineTo(x + w - 120, y + 9)
    .moveTo(x + 9, y + 120)
    .lineTo(x + 9, y + h - 120)
    .stroke({ width: 7, color: '#ffffff', alpha: 0.1, cap: 'round' });
  g.moveTo(x + 120, y + h - 9)
    .lineTo(x + w - 120, y + h - 9)
    .moveTo(x + w - 9, y + 120)
    .lineTo(x + w - 9, y + h - 120)
    .stroke({ width: 7, color: '#000000', alpha: 0.3, cap: 'round' });
}

/** The better boards carry a little more: a trim line round the plate (Mainstream, Enthusiast) and a second line for the top tier;
 * drawn first, so every part sits over it (the holes clear it with their own ring). */
function trim({ g, T, skin }: Scene): void {
  const { x, y, w, h } = layout.BD;
  if (skin.trim >= 1) {
    box(g, x + 120, y + 120, w - 240, h - 240, 70, { stroke: T.alu, lw: 5, sa: skin.trim >= 2 ? 0.3 : 0.16 });
  }
  if (skin.trim >= 2) {
    box(g, x + 150, y + 150, w - 300, h - 300, 60, { stroke: T.mul, lw: 3, sa: 0.22 });
  }
}

/** The rear I/O's shield plate (flush with the case's rear panel); the lanes to the connectors run over it, the connectors sit on it later. */
function shieldPlate({ g, T, P, geo }: Scene): void {
  const { x, y, w, h } = geo.io;
  box(g, x, y, w, h, 30, { fill: P.panel, stroke: P.edge, lw: 10 });
  box(g, x + 14, y + 14, w - 28, h - 28, 22, { stroke: P.edge, lw: 3, sa: 0.5 });
  // the wall's own sheet, in its plane: the ports pass through it
  shieldSheet(g, T, { x: x + 14, y: y + 20, w: layout.WALL_T - 28, h: h - 40 });
}

/** The ground plane: the whole board under the mask, a shade off the bare mask (the traces run in clear moats through it). */
function groundPlane({ g, P }: Scene): void {
  const { x, y, w, h } = layout.BD;
  g.roundRect(x + 56, y + 56, w - 112, h - 112, 80).fill({ color: P.pour, alpha: 0.3 });
}

/** The core voltage plane under the package edge, with its vias. */
function corePour({ g, P, geo }: Scene): void {
  const first = must(geo.vrmPhases[0], 'first phase'),
    last = must(geo.vrmPhases.at(-1), 'last phase'),
    py = layout.PKG.y - layout.SOCKET_E;
  const y0 = first.y + first.h;
  const west = first.x + 24,
    east = last.x + last.w - 24;
  const xl = Math.max(-840, first.x + 30),
    xr = Math.min(840, last.x + last.w - 30);
  g.poly([west, y0, east, y0, xr, py + 4, xl, py + 4]).fill({ color: P.pour });
  for (let y = y0 + 40; y < py; y += 60) {
    const t = (y - y0) / (py - y0),
      x0 = west + (xl - west) * t,
      x1 = east + (xr - east) * t;
    for (let x = x0 + 40; x < x1 - 20; x += 60) {
      g.circle(x, y, 5);
    }
  }
  g.fill({ color: P.tent, alpha: 0.7 });
}

/** The memory rail's plane, stitched. */
function memoryPour(sc: Scene): void {
  const { g, P, geo } = sc;
  const pr = {
    x: routes.vdimmStart(geo) - 30,
    y: geo.vdimmY - 56,
    w: routes.vdimmEnd(geo) + 30 - routes.vdimmStart(geo) + 30,
    h: 112,
  };
  box(g, pr.x, pr.y, pr.w, pr.h, 20, { fill: P.pour });
  stitch(sc, pr, { pitch: 52, rad: 5, a: 0.7 });
}

/** The regulators' areas under the copper that feeds them: the mask a shade deeper over the power planes, a silkscreen outline. */
function regulatorZones({ g, P, geo }: Scene): void {
  const zone = mix(P.board, '#000000', 0.22);
  box(g, geo.vrm.x, geo.vrm.y, geo.vrm.w, geo.vrm.h, 28, { fill: zone, stroke: P.silk, lw: 5, sa: 0.3 });
  box(g, geo.dvrm.x, geo.dvrm.y, geo.dvrm.w, geo.dvrm.h, 22, { fill: zone, stroke: P.silk, lw: 5, sa: 0.3 });
}

/** Everything under the traces. */
export function drawPlate(sc: Scene): void {
  substrate(sc);
  trim(sc);
  shieldPlate(sc);
  groundPlane(sc);
  corePour(sc);
  memoryPour(sc);
  regulatorZones(sc);
}
