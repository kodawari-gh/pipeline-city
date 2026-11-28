/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Container, Graphics } from 'pixi.js';
import { paintCable, paintTie, tiePoints } from '@/core/render/cable';
import { box } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import * as layout from '@/features/board/render/layout/layout';
import * as routes from '@/features/board/render/wiring/routes';
import { driveScale } from '@/features/storage/render/drives';
import { PLUG_TONE, SOCKET_TONE } from './caseTones';

// SATA cables and power leads.

/** A cage cell that exists, by index. */
function cell(i: number): layout.Rect {
  const c = layout.BAY_CELLS[i];
  if (!c) {
    throw new Error(`no drive cage cell ${i}`);
  }
  return c;
}

/** The data cable's plug height and column of a cage cell. */
function link(i: number): (typeof layout.SATA_LINK)[number] {
  const l = layout.SATA_LINK[i];
  if (!l) {
    throw new Error(`no SATA link ${i}`);
  }
  return l;
}

/**
 * Dense centre line of the SATA data cable from cage cell i to port i on the board edge (a Lane, for pulses): out of the drive's data
 * plug west to its own column (`SATA_LINK`), down to the port's row and west into the port. Columns run west to east in port order,
 * so no two cables cross; they cross the PSU cables in the gutter (under them).
 */
export function sataCablePath(i: number): routes.Lane {
  const c = cell(i),
    L = link(i),
    p = layout.sataPort(i);
  const y0 = c.y + L.plug,
    yPort = p.y + p.h / 2;
  const route: routes.Pt[] = [
    [c.x - 76, y0],
    [L.col, y0],
    [L.col, yPort],
    [p.x + p.w + 40, yPort],
  ];
  return routes.mkLane(routes.roundedPath(route, 70, 30));
}

const SATA_CABLE_W = 32;

function plugBox(g: Graphics, r: layout.Rect, accent: string): void {
  box(g, r.x + 4, r.y + 8, r.w, r.h, 8, { fill: '#000000', fa: 0.25 });
  box(g, r.x, r.y, r.w, r.h, 8, { fill: PLUG_TONE, stroke: accent, lw: 4, sa: 0.85 });
}

/** The data cable for the drive in cage cell i: the sleeve, the plug on the drive and the plug in the board's port. Sits under the PSU cables. */
export function sataLinkArt(T: Theme, i: number): Container {
  const root = new Container();
  const g = new Graphics();
  root.addChild(g);
  const c = cell(i),
    { pts } = sataCablePath(i),
    w = SATA_CABLE_W;
  paintCable(g, pts, { w, accent: T.mul });
  for (const t of tiePoints(pts, 1700, 500)) {
    paintTie(g, t, { w, accent: T.mul });
  }
  plugBox(g, { x: c.x - 82, y: c.y + link(i).plug - 34, w: 76, h: 68 }, T.mul); // drive end
  const e = pts.at(-1);
  if (e) {
    plugBox(g, { x: e[0] - 86, y: e[1] - 36, w: 86, h: 72 }, T.mul); // board end (plugs west into the port)
  }
  return root;
}

/**
 * The SATA power lead: one cable from a socket on the PSU's east face, east to the cage's west side and up it, with a plug on the
 * power connector of every installed drive (a daisy chain, the way a real build does it). `cells` are the occupied cage cells.
 */
export function sataPowerArt(T: Theme, cells: number[]): Container {
  const root = new Container();
  if (cells.length === 0) {
    return root;
  }
  const g = new Graphics();
  root.addChild(g);
  const k = driveScale(),
    x0 = layout.PSU.x + layout.PSU.w,
    ys = layout.PSU.y + layout.PSU.h / 2,
    X = layout.POWER_LEAD_X;
  const py = (i: number): number => cell(i).y + 359 * k;
  const top = Math.min(...cells.map((i) => py(i)));
  const trunk: routes.Pt[] = [
    [x0, ys],
    [X, ys],
    [X, top],
  ];
  const path = routes.roundedPath(trunk, 60, 30);
  paintCable(g, path, { w: 38, accent: T.ld });
  for (const t of tiePoints(path, 1500, 400)) {
    paintTie(g, t, { w: 38, accent: T.ld });
  }
  for (const i of cells) {
    const c = cell(i),
      y = py(i);
    paintCable(
      g,
      [
        [X, y],
        [c.x - 78, y],
      ],
      { w: 30, accent: T.ld },
    );
    plugBox(g, { x: c.x - 86, y: y - 56, w: 80, h: 112 }, T.ld);
  }
  box(g, x0 - 14, ys - 46, 36, 92, 8, { fill: SOCKET_TONE, stroke: T.ld, lw: 4, sa: 0.6 }); // socket on the PSU's east face
  return root;
}
