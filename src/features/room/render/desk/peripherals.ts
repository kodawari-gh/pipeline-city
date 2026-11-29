/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import type { Graphics } from 'pixi.js';
import { mix } from '@/core/render/ink';
import type { DeskGeo } from '../shell/persp';
import { hull, MOUSE, mouseBody, mouseOutline } from './mouseshape';
import { wheelGeom, wheelParts } from './mousewheel';
import type * as shapeTypes from './mouseshape';

// What lies on the desk in front of the monitor: the mat, the keyboard and the mouse. Each is a small box (or a dome, `mouseshape.ts`) placed on the desk top in
// plan: a centre, a yaw (they are turned a few degrees, like things somebody uses) and sizes in plan units; a point of it is turned, put on the desk top in the
// room's perspective (`persp.ts`: its sides run to the vanishing point) and lifted by its height. Plan depth is squashed to the screen by `MUG.e`, the same
// squash as the mug's rim.

/** The coffee mug on the desk: height, radius at the rim and at the base, and the squash of a circle (the ratio of an ellipse's height to its width). */
const MUG = { h: 1300, r: 560, rb: 450, e: 0.12 };

export interface PeriphLook {
  plastic: string;
  plasticLo: string;
  line: string;
  paper: string;
}

/** The desk and the monitor's middle across: where the things are placed from. */
export interface Spot {
  D: DeskGeo;
  monitorCx: number;
}

/** The keyboard (plan width, plan depth, height), turned `yaw` degrees. Sizes against the 24 inch. */
export const KEYBOARD = { w: 6200, d: 2900, h: 260, yaw: 7 };

/** Turns plan points about a centre on the desk top and puts them on the top in perspective: `(px, pz, h)` is across, toward the viewer, and up. */
export function placer(D: DeskGeo, centre: { x: number; y: number }, yawDeg: number): shapeTypes.Placer {
  const c = Math.cos((yawDeg * Math.PI) / 180),
    s = Math.sin((yawDeg * Math.PI) / 180);
  return (px: number, pz: number, h = 0): shapeTypes.Pt => {
    const x = centre.x + px * c - pz * s,
      y = centre.y + (px * s + pz * c) * MUG.e;
    return [D.xAt(x, (y - D.P.yH) / (D.yBack - D.P.yH)), y - h];
  };
}

/** Where the keyboard is (its centre at the feet line, a little west of the monitor's middle, so its right end clears the mouse). */
export const keyboardPlacer = (D: DeskGeo, monitorCx: number): shapeTypes.Placer =>
  placer(D, { x: monitorCx - 800, y: D.ys + 40 }, KEYBOARD.yaw);

/** Where the mouse is across, from the monitor's middle. */
const MOUSE_DX = 4000;
export const mousePlacer = (D: DeskGeo, monitorCx: number): shapeTypes.Placer =>
  placer(D, { x: monitorCx + MOUSE_DX, y: D.ys + 130 }, MOUSE.yaw);

const flat = (pts: shapeTypes.Pt[]): number[] => pts.flat();

/** The mat: a rectangle on the desk top, with a lit front edge. */
export function drawMat(o: Graphics, { D, monitorCx }: Spot): void {
  const p = placer(D, { x: monitorCx - 50, y: D.ys + 120 }, 0),
    w = KEYBOARD.w + 4200,
    d = 4800;
  o.poly(flat([p(-w / 2, -d / 2), p(w / 2, -d / 2), p(w / 2, d / 2), p(-w / 2, d / 2)]))
    .fill({ color: '#141c36' })
    .stroke({ width: 5, color: '#000000', alpha: 0.2, join: 'round' });
  o.poly(flat([p(-w / 2, d / 2), p(w / 2, d / 2), p(w / 2, d / 2 - 380), p(-w / 2, d / 2 - 380)])).fill({
    color: '#ffffff',
    alpha: 0.06,
  });
}

/** A soft shadow of a footprint on the desk top: the outline pushed east and toward the viewer (away from the lamp and the window), three times, a little larger and fainter each. */
function contact(o: Graphics, p: shapeTypes.Placer, shadow: { outline: shapeTypes.Pt[]; alpha: number }): void {
  for (const [k, g] of [
    [1.12, 0.4],
    [1.07, 0.6],
    [1.02, 1],
  ] as const) {
    o.poly(flat(shadow.outline.map(([x, z]) => p(x * k + 150, z * k + 60, 0)))).fill({
      color: '#000000',
      alpha: shadow.alpha * g * 0.45,
    });
  }
}

/** The keyboard's faces: the front, the end that faces the vanishing point (the east one if `eastSide`), the top. */
function keyboardBody(o: Graphics, p: shapeTypes.Placer, { L, eastSide }: { L: PeriphLook; eastSide: boolean }): void {
  const { w, d, h } = KEYBOARD,
    hw = w / 2,
    hd = d / 2,
    side = mix(L.plasticLo, '#000000', 0.2);
  o.poly(flat([p(-hw, hd), p(hw, hd), p(hw, hd, h), p(-hw, hd, h)]))
    .fill({ color: L.plasticLo })
    .stroke({ width: 5, color: '#000000', alpha: 0.3, join: 'round' });
  const e = eastSide ? hw : -hw;
  o.poly(flat([p(e, hd), p(e, -hd), p(e, -hd, h), p(e, hd, h)]))
    .fill({ color: side })
    .stroke({ width: 5, color: '#000000', alpha: 0.3, join: 'round' });
  o.poly(flat([p(-hw, hd, h), p(hw, hd, h), p(hw, -hd, h), p(-hw, -hd, h)]))
    .fill({ color: L.plastic })
    .stroke({ width: 5, color: L.line, join: 'round' });
  o.poly(flat([p(-hw, hd, h), p(hw, hd, h), p(hw, hd - 300, h), p(-hw, hd - 300, h)])).fill({
    color: '#ffffff',
    alpha: 0.06,
  });
}

/** The front row's keys as parts of the row's width: the space bar in the middle. */
const SPACE_ROW: [number, number][] = [
  [0, 0.1],
  [0.11, 0.2],
  [0.21, 0.3],
  [0.31, 0.69],
  [0.7, 0.79],
  [0.8, 0.89],
  [0.9, 1],
];

/** The keys of the row `r` (0 at the front). */
function rowKeys(r: number): [number, number][] {
  const n = r === 4 ? 14 : 15;
  return r === 0
    ? SPACE_ROW
    : Array.from({ length: n }, (_, k): [number, number] => [k / n + 0.004, (k + 1) / n - 0.004]);
}

/** One keycap, a little proud of the top: a dark front face and a lit top. */
function keycap(o: Graphics, p: shapeTypes.Placer, cap: { x0: number; x1: number; z0: number; z1: number }): void {
  const { x0, x1, z0, z1 } = cap,
    { h } = KEYBOARD,
    lift = 28,
    capCol = '#b8c2e4',
    capEdge = '#4a5679';
  o.poly(flat([p(x0, z1, h), p(x1, z1, h), p(x1, z1, h + lift), p(x0, z1, h + lift)])).fill({
    color: mix(capCol, '#000000', 0.18),
    alpha: 0.78,
  });
  o.poly(flat([p(x0, z1, h + lift), p(x1, z1, h + lift), p(x1, z0, h + lift), p(x0, z0, h + lift)]))
    .fill({ color: capCol, alpha: 0.78 })
    .stroke({ width: 3, color: capEdge, alpha: 0.7 });
}

/** Five rows of keycaps, from the front. */
function keycaps(o: Graphics, p: shapeTypes.Placer): void {
  const { w, d } = KEYBOARD,
    rows = 5,
    inset = 260,
    ix0 = -w / 2 + inset,
    ix1 = w / 2 - inset,
    rd = (d - 2 * 300) / rows;
  for (let r = 0; r < rows; r++) {
    const z1 = d / 2 - 330 - r * rd,
      z0 = z1 - rd * 0.78;
    for (const [a, b] of rowKeys(r)) {
      keycap(o, p, { x0: ix0 + (ix1 - ix0) * a, x1: ix0 + (ix1 - ix0) * b, z0, z1 });
    }
  }
}

/** The keyboard: a box turned a few degrees, its front and the side that faces the vanishing point, and a top of five rows of keycaps (the space bar in the front row) with a pair of lamps at the back. */
export function drawKeyboard(o: Graphics, L: PeriphLook, { D, monitorCx }: Spot): void {
  const p = keyboardPlacer(D, monitorCx),
    { w, d, h } = KEYBOARD,
    hw = w / 2,
    hd = d / 2;
  contact(o, p, {
    outline: [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ],
    alpha: 0.5,
  });
  keyboardBody(o, p, { L, eastSide: monitorCx - 800 < D.P.vx });
  keycaps(o, p);
  for (const [dx, col] of [
    [hw - 700, '#6dffa6'],
    [hw - 520, '#33406e'],
  ] as const) {
    const q = p(dx, -hd + 150, h);
    o.circle(q[0], q[1], 14).fill({ color: col, alpha: 0.9 });
  }
}

/** The mouse, from the owner's wireframe: a body turned a few degrees on the mat (`mouseBody`), with a scroll wheel in a slot. It has no cord or buttons yet. */
export function drawMouse(o: Graphics, L: PeriphLook, { D, monitorCx }: Spot): void {
  const p = mousePlacer(D, monitorCx),
    body = mouseBody(p, {
      shade: mix(L.plasticLo, '#000000', 0.1),
      crown: mix(L.plastic, '#9fb0e0', 0.4),
      skirt: '#0d1122',
    }),
    wheel = wheelGeom(monitorCx + MOUSE_DX > D.P.vx),
    zNearEnd = wheel.zNear + 14;
  contact(o, p, { outline: mouseOutline(1), alpha: 0.55 });
  // painter's order, from the far end (the buttons) to the near one; the wheel goes in between: the tiles nearer than its slot are drawn after it, because the dome rises behind it (toward the viewer) and hides what is under their line of sight
  drawTiles(
    o,
    body.stations.filter((s) => s.z < zNearEnd).flatMap((s) => s.tiles),
  );
  drawWheel(o, wheelParts(p, wheel));
  drawTiles(
    o,
    body.stations.filter((s) => s.z >= zNearEnd).flatMap((s) => s.tiles),
  );
  o.poly(flat(body.near), false).stroke({ width: 3, color: '#ffffff', alpha: 0.12, join: 'round' });
  o.poly(flat(hull(body.points))).stroke({ width: 5, color: '#000000', alpha: 0.3, join: 'round' });
}

function drawTiles(o: Graphics, tiles: shapeTypes.Tile[]): void {
  for (const { pts, col } of tiles) {
    o.poly(flat(pts)).fill({ color: col }).stroke({ width: 1.5, color: col });
  }
}

function drawWheel(o: Graphics, { slot, wall, strips }: ReturnType<typeof wheelParts>): void {
  o.poly(flat(slot)).fill({ color: '#02030a', alpha: 0.75 });
  o.poly(flat(wall.pts)).fill({ color: wall.col }).stroke({ width: 3, color: '#000000', alpha: 0.4, join: 'round' });
  for (const { pts, col } of strips) {
    o.poly(flat(pts)).fill({ color: col }).stroke({ width: 2, color: '#000000', alpha: 0.25, join: 'round' });
  }
}
