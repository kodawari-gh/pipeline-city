// The back of a case (casetray3d.ts): the tray's sheet with its real holes over a thin back panel.
import { Group, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { mat } from '@/core/render/three/materials';
import { seeThrough } from '@/core/render/three/pick';
import { CASE_Z } from '@/features/room/render/three/roomplan';
import { CASE_BD } from '../../layout/layout';
import { outlinePts, shapeOf, slab } from '../casekit3d';
import type * as casedetail3dTypes from '../casedetail3d';
import { TRAY_Z } from '../wires3d';
import { CPU_CUT } from './common';

/** The back panel's thickness: the tray's holes show it, dark, behind the sheet. */
const BACK_T = 16;

/** A keyhole: a round hole with a slot rising from it (layout centre of the round part), as a world outline. */
function keyhole({ x, y, r, slot }: { x: number; y: number; r: number; slot: number }): Vector2[] {
  const n = 14,
    out: Vector2[] = [],
    w = r * 0.48,
    a0 = Math.asin(w / r);
  // (round from the slot's east side by the south to its west side; the angle runs clockwise from north)
  for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * (Math.PI * 2 - 2 * a0);
    out.push(new Vector2(x + Math.sin(a) * r, -y + Math.cos(a) * r));
  }
  out.push(new Vector2(x - w, -(y - slot)), new Vector2(x + w, -(y - slot)));
  return out;
}

/** The Mini's holes: two columns of punched vents, and keyholes for a board's snap-in feet. */
function oemHoles(): Vector2[][] {
  const bd = CASE_BD,
    east = bd.x + bd.w,
    out: Vector2[][] = [];
  for (const x of [east + 1150, east + 1400]) {
    for (let y = bd.y + 1500; y + 300 < bd.y + bd.h - 60; y += 430) {
      out.push(outlinePts({ x, y, w: 80, h: 300 }, 40));
    }
  }
  for (const dy of [900, 2100, 3300]) {
    out.push(keyhole({ x: east + 420, y: bd.y + dy, r: 62, slot: 150 }));
  }
  return out;
}

/** The better cases' holes: the CPU cut-out, and pairs of lacing slots, to tie a bundle down through the tray. */
function lacingHoles(): Vector2[][] {
  const bd = CASE_BD,
    east = bd.x + bd.w,
    out: Vector2[][] = [outlinePts(CPU_CUT, 140)];
  for (let y = bd.y + 240; y + 300 < bd.y + bd.h; y += 760) {
    for (const dy of [0, 170]) {
      out.push(outlinePts({ x: east + 1500, y: y + dy, w: 130, h: 44 }, 22));
    }
  }
  return out;
}

/** The back of the case: a thin back panel and, on it, the tray's sheet with its real holes (world outlines). */
export function traySheet(f: casedetail3dTypes.Frame, outer: Vector2[], m: threeTypes.Material): Group {
  const g = new Group(),
    back = CASE_Z + BACK_T,
    holes = f.kind === 'oem' ? oemHoles() : lacingHoles();
  g.add(slab(shapeOf(outer), CASE_Z, back, m, 6), slab(shapeOf(outer, holes), back, TRAY_Z, m, 6));
  // (a hole shows the back panel in the dark: nothing behind the sheet is lit)
  const dark = mat(0x05_06_08, { roughness: 0.95 });
  for (const h of holes) {
    const floor = slab(shapeOf(h), back, back + 2, dark);
    g.add(seeThrough(floor));
  }
  return g;
}
