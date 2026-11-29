// The frame round the tray and the door's inner face (casetray3d.ts).
import { Group } from 'three';
import type * as threeTypes from 'three';
import { rectBox, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { seeThrough } from '@/core/render/three/pick';
import type { Cuts } from '@/features/room/render/shell/casedecor';
import { CASE, PSU, WALL_T } from '../../layout/layout';
import { FRONT, NONE, pads, rivets, ring, SIDE_T } from '../casekit3d';
import type * as casekit3dTypes from '../casekit3d';
import type * as casedetail3dTypes from '../casedetail3d';
import { TRAY_Z } from '../wires3d';
import { rivetM } from './common';

/** The width of the frame's flanges. */
const FLANGE_W = 120;

/** Where the door's hooks sit along the top rail: their middles (layout x) and their height (layout y). */
export interface Hooks {
  xs: readonly number[];
  y: number;
}

/** The flanges' span (layout x), and the case's front edge. */
interface Span {
  x0: number;
  x1: number;
  ex: number;
}

/** The riveted flanges round the tray: their faces, and a row of rivets on each wall just off the tray. */
function flanges(g: Group, f: casedetail3dTypes.Frame, { x0, x1 }: Span): void {
  const m = f.body,
    w = FLANGE_W,
    floor = PSU.y;
  g.add(softBox({ x: x0, y: f.yTop, w: x1 - x0, h: w }, TRAY_Z - 1, TRAY_Z + 10, m, 4));
  g.add(softBox({ x: x0, y: f.yTop + w, w, h: floor - f.yTop - w }, TRAY_Z - 1, TRAY_Z + 10, m, 4));
  g.add(softBox({ x: x1 - w, y: f.yTop + w, w, h: floor - f.yTop - w }, TRAY_Z - 1, TRAY_Z + 10, m, 4));
  const flat: casekit3dTypes.Spot[] = [],
    rear: casekit3dTypes.Spot[] = [],
    front: casekit3dTypes.Spot[] = [],
    top: casekit3dTypes.Spot[] = [],
    rv = rivetM(f.kind),
    step = 620;
  for (let x = x0 + 300; x < x1 - 200; x += step) {
    flat.push({ x, y: -(f.yTop + w / 2), z: TRAY_Z + 10 });
    top.push({ x, y: -f.yTop, z: TRAY_Z + 90 });
  }
  for (let y = f.yTop + 400; y < floor - 150; y += step) {
    flat.push({ x: x0 + w / 2, y: -y, z: TRAY_Z + 10 }, { x: x1 - w / 2, y: -y, z: TRAY_Z + 10 });
    rear.push({ x: x0, y: -y, z: TRAY_Z + 90 });
    front.push({ x: x1, y: -y, z: TRAY_Z + 90 });
  }
  g.add(rivets(flat, 'z+', 40, rv), rivets(rear, 'x+', 40, rv), rivets(front, 'x-', 40, rv), rivets(top, 'y-', 40, rv));
}

/** Where the rubber bumpers sit on the opening's rim: beside each hook, under the opening below each, and up both ends. */
function bumperSpots(f: casedetail3dTypes.Frame, { x0, x1, ex }: Span, hooks: Hooks): casekit3dTypes.Spot[] {
  const rim: casekit3dTypes.Spot[] = [],
    z = FRONT - SIDE_T - 1,
    lowY = (f.yBot + CASE.y + CASE.h) / 2;
  for (const x of hooks.xs) {
    rim.push({ x: x - 380, y: -hooks.y, z }, { x: x + 380, y: -hooks.y, z });
  }
  for (const x of hooks.xs) {
    rim.push({ x, y: -lowY, z });
  }
  for (const y of [f.yTop + 500, (f.yTop + f.yBot) / 2, f.yBot - 500]) {
    rim.push({ x: (CASE.x + x0) / 2, y: -y, z }, { x: (x1 + ex) / 2, y: -y, z });
  }
  return rim;
}

/** The receivers of the door's hooks, on the opening's rim at the top. */
function receivers(g: Group, kind: casedetail3dTypes.Frame['kind'], hooks: Hooks): void {
  const z1 = FRONT - SIDE_T,
    dark = mat(0x05_06_08, { roughness: 0.9 }),
    lipM = rivetM(kind);
  for (const x of hooks.xs) {
    const plate = rectBox({ x: x - 96, y: hooks.y - 28, w: 192, h: 56 }, z1 - 1, z1 + 1, lipM),
      slot = rectBox({ x: x - 76, y: hooks.y - 15, w: 152, h: 30 }, z1, z1 + 2, dark);
    g.add(seeThrough(plate));
    g.add(seeThrough(slot));
  }
}

/**
 * The frame round the tray: a riveted flange along the top, the rear and the front of the tray, rows of rivets on the walls that meet it, and the side
 * opening's finish: a rolled lip inside it, the rubber bumpers the door closes on and the receivers of its hooks.
 */
export function frameDetail(f: casedetail3dTypes.Frame, ex: number, hooks: Hooks): Group {
  const g = new Group(),
    span: Span = { x0: CASE.x + WALL_T, x1: ex - 160, ex },
    z1 = FRONT - SIDE_T;
  flanges(g, f, span);
  // the opening: the lip rolled in round it, and on its rim the door's bumpers and receivers
  const open: geometryTypes.RectLike = { x: span.x0, y: f.yTop, w: span.x1 - span.x0, h: f.yBot - f.yTop };
  g.add(ring(open, 18, NONE, 0, z1 - 26, z1, f.body, 38));
  const rubber = mat(0x05_06_08, { roughness: 0.92 });
  const bumpers = bumperSpots(f, span, hooks);
  g.add(pads(bumpers, 'z+', 34, rubber));
  receivers(g, f.kind, hooks);
  return g;
}

/**
 * The door's inner face (its meshes on `side`, where they swing with it): a hem folded along its edge, and a hook over each receiver in the frame's
 * rim at the top. They sit in the sheet's thickness and in the body while the door is shut.
 */
export function doorInner(
  side: Group,
  sheet: geometryTypes.RectLike,
  { rad, cuts, m, hooks }: { rad: number; cuts: Cuts; m: threeTypes.Material; hooks: Hooks },
): void {
  const z1 = FRONT - SIDE_T;
  side.add(ring(sheet, rad, cuts, 0, z1 - 16, z1, m, 56));
  for (const x of hooks.xs) {
    side.add(
      rectBox({ x: x - 70, y: hooks.y - 44, w: 140, h: 26 }, z1 - 46, z1, m),
      rectBox({ x: x - 70, y: hooks.y - 44, w: 140, h: 70 }, z1 - 46, z1 - 34, m),
    );
  }
}
