// The leads of a new case, coiled on the tray (casetray3d.ts).
import { Group } from 'three';
import { rectBox, softBox } from '@/core/render/three/geometry';
import { NYLON, mat } from '@/core/render/three/materials';
import { seeThrough } from '@/core/render/three/pick';
import type { V3 } from '@/core/render/three/rope';
import { cableMesh, fromSlot, TRAY_Z } from '../wires3d';
import { LEADS, leadHole } from './leadLooks';

/** Lead `i`'s path: out of the hole, two turns of radius `r` round (cx, cy), then a tail to its plug. */
function coilPath(
  start: V3,
  i: number,
  { cx, cy, count }: { cx: number; cy: number; count: number },
): { pts: V3[]; tail: V3; zc: number } {
  const pts: V3[] = [start, [start[0], start[1], TRAY_Z + 60]],
    r = 200 + (i % 3) * 22,
    turns = 2.25,
    n = 44,
    zc = TRAY_Z + 60 + (i % 3) * 22;
  let last = start;
  for (let k = 0; k <= n; k++) {
    const a = -Math.PI / 2 + (k / n) * turns * Math.PI * 2;
    last = [cx + Math.cos(a) * r, -cy + Math.sin(a) * r, zc];
    pts.push(last);
  }
  const tail: V3 = [last[0] + (i - count / 2) * 36, last[1] - 240 - i * 30, zc + 8];
  pts.push(tail);
  return { pts, tail, zc };
}

/** The leads as a new case ships them, with no board to plug into: two turns on the tray over their hole, tied, their plugs hanging at the ends. */
export function leadCoil(): Group {
  const g = new Group(),
    hole = leadHole(),
    cx = hole.x + hole.w / 2,
    cy = hole.y - 340,
    all = ['F_PANEL', 'USB_2', 'USB_3'].flatMap((h) => LEADS[h]?.looks ?? []),
    from = fromSlot(hole, all.length);
  for (const [i, end] of from.entries()) {
    const look = all[i];
    if (!look) {
      continue;
    }
    const { pts, tail, zc } = coilPath(end.at, i, { cx, cy, count: all.length });
    g.add(cableMesh(pts, look));
    const plug = mat(0x1d_1e_22, { roughness: 0.5 });
    g.add(softBox({ x: tail[0] - 36, y: -tail[1], w: 72, h: 90 }, zc - 26, zc + 34, plug, 6));
  }
  // the tie
  const nylon = mat(NYLON, { roughness: 0.6 });
  g.add(rectBox({ x: cx - 34, y: cy - 280, w: 68, h: 100 }, TRAY_Z + 30, TRAY_Z + 134, nylon));
  g.traverse(seeThrough);
  return g;
}
